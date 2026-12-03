import { createAxiosInstance, handleAxiosError, resolveConnection } from '../utils';

import fs from 'fs';
import { globSync } from 'glob';
import logger from '../logger';
import path from 'path';

const SUPPORTED_EXTENSION = '.tar.gz';

/**
 * Handle import-script command.
 *
 * Uploads one custom collector script archive (.tar.gz only) matched by --include
 * to the fleet REST API (api/fleet/scripts). One upload is one archive.
 *
 * If a script with the same name and version already exists, its archive is replaced (PUT),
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
        const raw = listResponse.data?.items ?? listResponse.data;
        existingScripts = Array.isArray(raw) ? raw : [];
    } catch (error) {
        handleAxiosError(error, 'fetch existing scripts');
        throw error;
    }

    // Find script with matching name and version
    const existing = existingScripts.find(
        (s: any) => s.name === scriptName && s.version === scriptVersion
    ) ?? null;

    const payload: Record<string, any> = { name: scriptName, version: scriptVersion, data };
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
            `(id=${id ?? existing?.id ?? 'unknown'}, version=${version ?? scriptVersion}, checksum=${checksum ?? 'unknown'}): ${response.status}`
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
