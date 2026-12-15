import { compareVersions, createAxiosInstance, getConfigs, handleAxiosError, pickConfig, resolveConnection } from '../utils';

import logger from '../logger';

async function deleteById(
    axiosInstance: ReturnType<typeof createAxiosInstance>,
    server: string,
    token: string,
    configId: string
): Promise<any> {
    const url = `https://${server}/api/fleet/configurations/${encodeURIComponent(configId)}`;

    const context = `configuration (id=${configId})`;
    logger.info(`Deleting ${context} ...`);

    try {
        const response = await axiosInstance.delete(url, {
            headers: { 'Authorization': `apiToken ${token}` }
        });

        logger.info(`Successfully deleted ${context}: ${response.status}`);

        const data = response.data;

        if (data?.status) {
            logger.info(`Status: ${data.status}...`);
        }

        if (data?.message) {
            logger.info(`Message: ${data.message}`);
        }

        if (data && logger.isDebugEnabled()) {
            logger.debug(JSON.stringify(data, null, 2));
        }

        return data;

    } catch (error: any) {
        handleAxiosError(error, `to delete ${context}`);
        throw error;
    }
}

/**
 * Handle delete-config command.
 *
 * By ID:             --configuration-id deletes that one entry.
 * By name + version: --config-name and --config-version resolve to one entry, which is deleted.
 * By name:           --config-name alone deletes every version of that name and needs --yes.
 *
 * The backend refuses to delete a configuration that still has an assignment (409), the
 * backend error is shown as is.
 */
export async function handleDelete(argv: any): Promise<any> {
    const { server, token, type } = resolveConnection(argv);
    const configId: string | undefined = argv['configuration-id'];
    const name: string | undefined = argv['config-name'];
    const version: string | undefined = argv['config-version'];

    if (!configId && !name) {
        throw new Error('Missing required parameter: --configuration-id, or --config-name to delete by name');
    }

    const axiosInstance = createAxiosInstance();

    if (configId) {
        return deleteById(axiosInstance, server, token, configId);
    }

    if (!type) {
        throw new Error('Missing required parameter: --type');
    }

    const configs = await getConfigs(axiosInstance, server, token, type);

    if (version) {
        const target = pickConfig(configs, name as string, version);
        return deleteById(axiosInstance, server, token, target.id);
    }

    const targets = configs
        .filter(c => c.name === name)
        .sort((a, b) => compareVersions(a.version, b.version));
    if (targets.length === 0) {
        // pickConfig reports the existing names
        pickConfig(configs, name as string, undefined, true);
    }

    const versions = targets.map(c => c.version).join(', ');
    if (!argv.yes) {
        throw new Error(
            `This deletes all ${targets.length} version(s) of "${name}" (${versions}). Use --yes to confirm, ` +
            `or add --config-version to delete one version.`
        );
    }

    const results: any[] = [];
    let failed = 0;
    for (const target of targets) {
        try {
            results.push(await deleteById(axiosInstance, server, token, target.id));
        } catch {
            failed++;
            logger.error(`Could not delete "${name}" version ${target.version} (id=${target.id}), continuing`);
        }
    }

    if (failed > 0) {
        throw new Error(`${failed} of ${targets.length} version(s) of "${name}" could not be deleted`);
    }
    logger.info(`Deleted all ${targets.length} version(s) of "${name}"`);
    return results;
}
