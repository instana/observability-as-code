import axios from 'axios';
import https from 'https';
import logger from './logger';
import { validateServerAddress } from './validators';

/**
 * Parse an array of key=value tag strings into a Record.
 * Callers are expected to validate that tagsInput is non-empty before calling.
 *
 * When allowEmpty is false (default), an empty value throws an error.
 * When allowEmpty is true, an empty value (key=) is permitted and signals tag deletion
 * for the set-tag command. Note: whitespace-only values are trimmed and treated as empty,
 * since whitespace-only values are not meaningful in this context.
 */
export function parseTags(tagsInput: string[], allowEmpty = false): Record<string, string> {
    const tags: Record<string, string> = {};

    for (const tag of tagsInput) {
        const eqIndex = String(tag).indexOf('=');
        if (eqIndex === -1) {
            throw new Error(
                allowEmpty
                    ? `Invalid tag format: ${tag}. Expected key=value or key= (to delete)`
                    : `Invalid tag format: ${tag}. Expected key=value`
            );
        }
        const key = tag.slice(0, eqIndex).trim();
        const value = tag.slice(eqIndex + 1).trim();
        if (!key) {
            throw new Error(
                allowEmpty
                    ? `Invalid tag format: ${tag}. Expected key=value or key= (to delete)`
                    : `Invalid tag format: ${tag}. Expected key=value`
            );
        }
        if (!allowEmpty && !value) {
            throw new Error(`Invalid tag format: ${tag}. Expected key=value`);
        }
        tags[key] = value;
    }

    return tags;
}

/**
 * Create an axios instance that skips TLS certificate verification.
 * TLS certificate verification is disabled intentionally to support environments
 * where the Instana server uses self-signed certificates (e.g. on-prem deployments).
 */
export function createAxiosInstance() {
    return axios.create({
        httpsAgent: new https.Agent({
            rejectUnauthorized: false
        })
    });
}

/**
 * Log an axios (or generic) error with context.
 */
export function handleAxiosError(error: any, context: string): void {
    if (axios.isAxiosError(error)) {
        if (error.response) {
            logger.error(`Failed ${context}: ${JSON.stringify(error.response.data)}`);
        } else {
            logger.error(`Failed ${context}: ${error.message}`);
        }
    } else {
        logger.error(`Failed ${context}: ${String(error)}`);
    }
}

/**
 * Resolves and validates the common connection parameters (server, token, type, debug)
 * shared across all fleet commands. Extracted to avoid duplication between sendAgentRequest
 * and other handlers (e.g. handleList) that cannot reuse sendAgentRequest directly.
 */
export function resolveConnection(argv: any): { server: string; token: string; type: string | undefined } {
    const server = argv.server ?? process.env.INSTANA_SERVER;
    if (!server) {
        throw new Error('Missing server. Specify --server or set INSTANA_SERVER');
    }

    const token = argv.token ?? process.env.INSTANA_API_TOKEN;
    if (!token) {
        throw new Error('Missing API token. Specify --token or set INSTANA_API_TOKEN');
    }

    if (argv.debug) {
        logger.level = 'debug';
    }

    validateServerAddress(server);

    return { server, token, type: argv.type };
}

/**
 * Shared handler logic for all agent control actions (restart, deploy, update-config).
 * Resolves server/token, validates inputs, builds and sends the POST request.
 */
export async function sendAgentRequest(
    action: string,
    argv: any,
    configurationId?: string,
    tagsToApply?: Record<string, string>
): Promise<any> {
    const { server, token, type } = resolveConnection(argv);

    if (!type) {
        throw new Error('Missing required parameter: --type');
    }

    const tagsInput: string[] = [].concat(argv.tag ?? []).filter(Boolean);
    if (tagsInput.length === 0) {
        throw new Error('Missing required parameter: --tag (at least one tag is required)');
    }
    const tags = parseTags(tagsInput);

    const args: Record<string, any> = {
        ...(configurationId && { configurationId }),
        ...(tagsToApply && { tags: tagsToApply })
    };

    const request: Record<string, any> = {
        action,
        type,
        tags,
        ...(Object.keys(args).length > 0 && { args })
    };

    const axiosInstance = createAxiosInstance();
    const url = `https://${server}/api/unified-agent-request`;

    try {
        logger.info(`Sending ${action} request...`);

        const response = await axiosInstance.post(url, request, {
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `apiToken ${token}`
            }
        });

        const data = response.data;

        logger.info(`Request accepted`);
        logger.info(`Request ID: ${data.requestId}`);
        logger.info(`Status: ${data.status}`);

        if (data.message) {
            logger.info(`Message: ${data.message}`);
        }

        if (logger.isDebugEnabled()) {
            logger.debug(JSON.stringify(data, null, 2));
        }

        return data;

    } catch (error: any) {
        handleAxiosError(error, `${action} request`);
        throw error;
    }
}

export interface FleetConfig {
    id: string;
    name: string;
    version: string;
}

/**
 * Compare two major.minor.patch versions numerically, so that 1.10.0 sorts after 1.9.0.
 * Missing or non-numeric parts count as 0.
 */
export function compareVersions(a: string, b: string): number {
    const parse = (v: string) => String(v ?? '').split('.').slice(0, 3).map(n => parseInt(n, 10) || 0);
    const pa = parse(a);
    const pb = parse(b);
    for (let i = 0; i < 3; i++) {
        const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (diff !== 0) {
            return diff;
        }
    }
    return 0;
}

/**
 * Fetch all configurations of a type and normalise both response shapes to { id, name, version }:
 * list objects use configuration_id / version, the create response uses id / configuration_version.
 * The API has no name or version filter, so callers filter client-side.
 */
export async function getConfigs(
    axiosInstance: ReturnType<typeof createAxiosInstance>,
    server: string,
    token: string,
    type: string
): Promise<FleetConfig[]> {
    try {
        logger.info(`Fetching existing configurations for type: ${type}...`);
        const response = await axiosInstance.get(`https://${server}/api/fleet/configurations`, {
            params: { type },
            headers: { 'Authorization': `apiToken ${token}` }
        });
        const raw = response.data?.items ?? response.data ?? [];
        return (Array.isArray(raw) ? raw : []).map((c: any) => ({
            id: c.configuration_id ?? c.id,
            name: c.name,
            version: c.version ?? c.configuration_version
        }));
    } catch (error) {
        handleAxiosError(error, 'fetch existing configurations');
        throw error;
    }
}

/**
 * Resolve a configuration name plus a version, or the latest version, to exactly one configuration.
 * The error message lists the existing names or the available versions.
 */
export function pickConfig(
    configs: FleetConfig[],
    name: string,
    version?: string,
    latest?: boolean
): FleetConfig {
    const versions = configs
        .filter(c => c.name === name)
        .sort((a, b) => compareVersions(a.version, b.version));
    if (versions.length === 0) {
        const names = [...new Set(configs.map(c => c.name))];
        throw new Error(`Configuration "${name}" not found. Existing names: ${names.join(', ') || 'none'}`);
    }
    const available = versions.map(c => c.version).join(', ');
    if (version) {
        const found = versions.find(c => c.version === version);
        if (!found) {
            throw new Error(`Configuration "${name}" has no version ${version}. Available: ${available}`);
        }
        return found;
    }
    if (latest) {
        return versions[versions.length - 1];
    }
    throw new Error(`A version is required for "${name}". Available versions: ${available}`);
}
