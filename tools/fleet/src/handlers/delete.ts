import { createAxiosInstance, handleAxiosError, resolveConnection } from '../utils';

import logger from '../logger';

export async function handleDelete(argv: any): Promise<any> {
    const { server, token } = resolveConnection(argv);
    const configId: string | undefined = argv['configuration-id'];

    if (!configId) {
        throw new Error('Missing required parameter: --configuration-id');
    }

    const url = `https://${server}/api/fleet/configurations/${encodeURIComponent(configId)}`;

    const context = `configuration (id=${configId})`;
    logger.info(`Deleting ${context} ...`);

    const axiosInstance = createAxiosInstance();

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
