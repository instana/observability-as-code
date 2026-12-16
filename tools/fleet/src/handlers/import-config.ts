import { createAxiosInstance, getConfigs, handleAxiosError, resolveConnection } from '../utils';

import fs from 'fs';
import { globSync } from 'glob';
import logger from '../logger';
import path from 'path';

type ConfigFile = { name: string; data: string };

/**
 * The backend requires a version on create (422 "version must not be null" without one) and,
 * until it honours the requested one, assigns the real version itself: 1.0.0, or the next minor
 * of the highest existing version of this name. This value is therefore only a placeholder.
 *
 * Change together with forceVersionAfterCreate when the backend honours `version` on create.
 * After that, the same call would try to create 1.0.0 again, which usually exists already.
 */
const PLACEHOLDER_VERSION = '1.0.0';

/**
 * TEMPORARY WORKAROUND (backend bug): POST /api/fleet/configurations ignores the requested
 * version and always assigns 1.0.0 or the next minor. PUT accepts it.
 * Remove this function, and change PLACEHOLDER_VERSION with it, once the backend honours
 * `version` on create.
 *
 * The PUT only ever targets the entry that was created a moment ago, so no existing
 * version is modified. If it fails, that new entry is deleted again.
 *
 * Not atomic: between the POST and the PUT an entry with the wrong version exists, and if
 * the cleanup DELETE fails too it stays behind (its ID is logged). This is why it is only
 * a workaround until the backend honours `version` on create.
 */
async function forceVersionAfterCreate(
    axiosInstance: ReturnType<typeof createAxiosInstance>,
    conn: { server: string; token: string; type: string },
    createdId: string,
    name: string,
    version: string,
    files: ConfigFile[]
): Promise<void> {
    const headers = {
        'Content-Type': 'application/json',
        'Authorization': `apiToken ${conn.token}`
    };
    const entryUrl = `https://${conn.server}/api/fleet/configurations/${encodeURIComponent(createdId)}`;
    const payload = { name, type: conn.type, version, configuration: { files } };

    if (logger.isDebugEnabled()) {
        logger.debug(`PUT payload: ${JSON.stringify({ ...payload, configuration: { files: files.map(f => ({ ...f, data: '<base64>' })) } }, null, 2)}`);
    }

    try {
        const response = await axiosInstance.put(entryUrl, payload, { headers });
        if (logger.isDebugEnabled()) {
            logger.debug(`PUT response: ${JSON.stringify(response.data, null, 2)}`);
        }
    } catch (error) {
        handleAxiosError(error, `set version ${version} on configuration "${name}"`);
        try {
            await axiosInstance.delete(entryUrl, { headers: { 'Authorization': `apiToken ${conn.token}` } });
            logger.error(`Nothing was imported under version ${version}. The new entry (id=${createdId}) was removed again.`);
        } catch (cleanupError) {
            handleAxiosError(cleanupError, `remove the new entry (id=${createdId})`);
            logger.error(
                `Remove it manually: id ${createdId}, name "${name}". Nothing was imported under version ${version}.`
            );
        }
        throw error;
    }

    const stored = (await getConfigs(axiosInstance, conn.server, conn.token, conn.type)).find(c => c.id === createdId);
    if (!stored || stored.version !== version) {
        throw new Error(
            `Version check failed: expected ${version}, backend has ${stored?.version ?? 'no entry'} (id ${createdId})`
        );
    }
}

/**
 * Handle import-config command.
 *
 * Reads configuration files matched by --include from a single folder and creates them as a
 * new version of the named configuration via the fleet REST API. Every import is a POST, so
 * an existing configuration entry (and its ID) is never overwritten.
 *
 * Without --config-version the backend assigns the version. With it, the version is set
 * on the new entry by forceVersionAfterCreate. If that version already exists, nothing is sent.
 *
 * Only single-folder import is supported. If --include matches files across multiple
 * sub-directories, the command fails fast with a clear error.
 */
export async function handleImport(argv: any): Promise<void> {
    const { server, token, type } = resolveConnection(argv);

    if (!type) {
        throw new Error('Missing required parameter: --type');
    }

    const includePattern: string = argv.include;
    const configName: string = argv['config-name'];
    const configVersion: string | undefined = argv['config-version'];

    const matchedPaths = globSync(includePattern);
    if (matchedPaths.length === 0) {
        throw new Error(`No files matched pattern: ${includePattern}`);
    }

    // All matched files must share the same immediate parent directory.
    const dirs = new Set(matchedPaths.map(f => path.dirname(f)));
    if (dirs.size > 1) {
        const folderNames = [...dirs].join(', ');
        throw new Error(
            `--include matched files across ${dirs.size} directories (${folderNames}). ` +
            `Only files from a single directory are supported. Use a more specific pattern.`
        );
    }

    const files = matchedPaths;

    const newFiles: ConfigFile[] = files.map(f => ({
        name: path.basename(f),
        data: fs.readFileSync(f).toString('base64')
    }));

    logger.info(`Processing configuration "${configName}" (${newFiles.length} file(s): ${newFiles.map(f => f.name).join(', ')})`);

    const axiosInstance = createAxiosInstance();
    const headers = {
        'Content-Type': 'application/json',
        'Authorization': `apiToken ${token}`
    };
    const listUrl = `https://${server}/api/fleet/configurations`;

    const existingConfigs = await getConfigs(axiosInstance, server, token, type);

    if (configVersion) {
        const duplicate = existingConfigs.find(c => c.name === configName && c.version === configVersion);
        if (duplicate) {
            throw new Error(
                `Configuration "${configName}" version ${configVersion} already exists (id ${duplicate.id}). Versions are immutable.`
            );
        }
    }

    const payload: Record<string, any> = {
        name: configName,
        type,
        version: configVersion ?? PLACEHOLDER_VERSION,
        configuration: { files: newFiles }
    };
    if (logger.isDebugEnabled()) {
        logger.debug(`POST payload: ${JSON.stringify({ ...payload, configuration: { files: newFiles.map(f => ({ ...f, data: '<base64>' })) } }, null, 2)}`);
    }

    let response;
    try {
        response = await axiosInstance.post(listUrl, payload, { headers });
    } catch (error) {
        handleAxiosError(error, `create configuration "${configName}"`);
        throw error;
    }
    if (logger.isDebugEnabled()) {
        logger.debug(`POST response: ${JSON.stringify(response.data, null, 2)}`);
    }

    const createdId: string | undefined = response.data?.id;
    const createdVersion: string | undefined = response.data?.configuration_version;
    if (!createdId || !createdVersion) {
        throw new Error('Unexpected response to create: missing id or configuration_version');
    }

    let finalVersion = createdVersion;
    if (configVersion && createdVersion !== configVersion) {
        await forceVersionAfterCreate(axiosInstance, { server, token, type }, createdId, configName, configVersion, newFiles);
        finalVersion = configVersion;
    }

    logger.info(`Successfully created configuration "${configName}" (id=${createdId}, version=${finalVersion}): ${response.status}`);
}
