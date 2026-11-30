import { createAxiosInstance, handleAxiosError, resolveConnection } from '../utils';

import fs from 'fs';
import { globSync } from 'glob';
import logger from '../logger';
import path from 'path';

const SUPPORTED_EXTENSION = '.tar.gz';

/** Compares x.y.z version strings numerically, so 1.10.0 is higher than 1.9.0. */
function compareVersions(a: string, b: string): number {
    const pa = (a ?? '').split('.').map(n => parseInt(n, 10) || 0);
    const pb = (b ?? '').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
        const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (diff !== 0) {
            return diff;
        }
    }
    return 0;
}

/**
 * Handle import-script command.
 *
 * Uploads one custom collector script archive (.tar.gz only) matched by --include
 * to the fleet REST API (api/fleet/scripts). One upload is one archive.
 *
 * If a script with the same name already exists, its archive is replaced (PUT),
 * otherwise a new script is created (POST).
 */
export async function handleScript(argv: any): Promise<void> {
    const { server, token } = resolveConnection(argv);

    const includePattern: string = argv.include;
    const scriptName: string = argv['script-name'];
    const scriptVersion: string = argv['script-version'];
    const scriptDesc: string | undefined = argv['script-desc'];

    const matchedPaths = globSync(includePattern);
    if (matchedPaths.length === 0) {
        throw new Error(`No files matched pattern: ${includePattern}`);
    }
    if (matchedPaths.length > 1) {
        throw new Error(
            `--include matched ${matchedPaths.length} files (${matchedPaths.join(', ')}). ` +
            `A script is a single ${SUPPORTED_EXTENSION} archive. Use a more specific pattern.`
        );
    }

    const filePath = matchedPaths[0];
    if (!filePath.toLowerCase().endsWith(SUPPORTED_EXTENSION)) {
        throw new Error(`Only ${SUPPORTED_EXTENSION} files are supported for scripts. Unsupported file: ${filePath}`);
    }

    const data = fs.readFileSync(filePath).toString('base64');
    logger.info(`Processing script "${scriptName}" (file: ${path.basename(filePath)})...`);

    const axiosInstance = createAxiosInstance();
    const headers = {
        'Content-Type': 'application/json',
        'Authorization': `apiToken ${token}`
    };
    const baseUrl = `https://${server}/api/fleet/scripts`;

    // List script metadata (no archive) to check if one with this name already exists
    let existingScripts: any[] = [];
    try {
        logger.info('Fetching existing scripts...');
        const listResponse = await axiosInstance.get(baseUrl, {
            headers: { 'Authorization': `apiToken ${token}` }
        });
        existingScripts = listResponse.data?.items ?? listResponse.data ?? [];
    } catch (error) {
        handleAxiosError(error, 'fetch existing scripts');
        throw error;
    }

    // The list holds one entry per name and version.
    // With --script-version: update only the entry with exactly that version.
    // Without it: update the entry with the highest version.
    const sameName = existingScripts.filter((s: any) => s.name === scriptName);
    const existing = scriptVersion
        ? sameName.find((s: any) => s.version === scriptVersion) ?? null
        : sameName.sort((a: any, b: any) => compareVersions(b.version, a.version))[0] ?? null;

    // The version is optional: without it the backend creates 1.0.0, bumps the minor version
    // of an existing name on create, or bumps the patch version on update.
    const payload: Record<string, any> = { name: scriptName, data };
    if (scriptVersion) {
        payload.version = scriptVersion;
    }
    // The description belongs to one version. Send it only when given, so an update without
    // --script-desc clears the stored one, as the backend does.
    if (scriptDesc !== undefined && scriptDesc !== null) {
        payload.description = scriptDesc;
    }
    if (logger.isDebugEnabled()) {
        logger.debug(`Payload: ${JSON.stringify({ ...payload, data: '<base64>' }, null, 2)}`);
    }

    try {
        let response;
        if (existing) {
            logger.info(`Existing script found for "${scriptName}" (id=${existing.id}) - updating...`);
            response = await axiosInstance.put(`${baseUrl}/${existing.id}`, payload, { headers });
        } else {
            logger.info(`No existing script found for "${scriptName}" - creating...`);
            response = await axiosInstance.post(baseUrl, payload, { headers });
        }
        const { id, version, checksum, message } = response.data ?? {};
        logger.info(
            `Successfully ${existing ? 'updated' : 'created'} script "${scriptName}" ` +
            `(id=${id ?? existing?.id ?? 'unknown'}, version=${version ?? scriptVersion ?? 'unknown'}, checksum=${checksum ?? 'unknown'}): ${response.status}`
        );
        if (message) {
            logger.info(message);
        }
        if (logger.isDebugEnabled()) {
            logger.debug(`Response: ${JSON.stringify(response.data, null, 2)}`);
        }
    } catch (error) {
        handleAxiosError(error, `${existing ? 'update' : 'create'} script "${scriptName}"`);
        throw error;
    }
}
