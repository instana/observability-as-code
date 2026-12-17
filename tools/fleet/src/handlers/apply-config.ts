import { FleetConfig, configsByName, createAxiosInstance, getAssignments, getConfigs, parseTags, pickConfig, resolveConnection, sendAgentRequest } from '../utils';

import logger from '../logger';

const AGENT = 'com.ibm.instana.agent';
const OTEL_COLLECTOR = 'com.ibm.opentelemetrycollector';
const CUSTOM_COLLECTOR = 'com.ibm.instana.customcollector';

/**
 * For an extension, "apply" means update once it runs on the host, and deploy the first time.
 * The host has the extension if it has an assignment for any version of this configuration name.
 */
async function isDeployedOnHost( axiosInstance: ReturnType<typeof createAxiosInstance>, server: string, token: string, type: string, sameName: FleetConfig[], host: string): Promise<boolean> {
    const ids = new Set(sameName.map(c => c.id));
    const assignments = await getAssignments(axiosInstance, server, token, type);
    return assignments.some(a => ids.has(a.configurationId) && a.host?.toLowerCase() === host.toLowerCase());
}

/**
 * Handle apply-config command.
 *
 * Resolves --config-name and --config-version to one stored configuration and pushes it to the
 * agents selected by --tag. Which requests are sent depends on the type:
 *
 *   com.ibm.instana.agent            agent.configuration.update, then agent.restart
 *   com.ibm.opentelemetrycollector   agent.configuration.update (the supervisor applies the change itself)
 *   com.ibm.instana.customcollector  agent.configuration.update if the host already has this configuration
 *                                    assigned, otherwise agent.component.deploy. The host is taken from
 *                                    --tag hostname=<fqdn>.
 */
export async function handleApply(argv: any): Promise<any> {
    const { server, token, type } = resolveConnection(argv);
    const name: string = argv['config-name'];
    const version: string = argv['config-version'];

    if (!type) {
        throw new Error('Missing required parameter: --type');
    }
    if (![AGENT, OTEL_COLLECTOR, CUSTOM_COLLECTOR].includes(type)) {
        throw new Error(`Unsupported type: ${type}`);
    }

    const tagsInput: string[] = ([] as string[]).concat(argv.tag ?? []).filter(Boolean);
    const tags = parseTags(tagsInput);
    let host: string | undefined;
    if (type === CUSTOM_COLLECTOR) {
        host = tags.hostname;
        if (!host) {
            throw new Error(
                'Applying a configuration of type com.ibm.instana.customcollector needs --tag hostname=<fqdn>, ' +
                'to find out whether it is already deployed on that host'
            );
        }
    }

    const axiosInstance = createAxiosInstance();
    const configs = await getConfigs(axiosInstance, server, token, type);
    const target = pickConfig(configs, name, version);
    logger.info(`Applying configuration "${name}" version ${version} (id=${target.id})`);

    if (type === CUSTOM_COLLECTOR) {
        const deployed = await isDeployedOnHost(
            axiosInstance, server, token, type, configsByName(configs, name), host as string
        );
        return sendAgentRequest(deployed ? 'agent.configuration.update' : 'agent.component.deploy', argv, target.id);
    }

    const result = await sendAgentRequest('agent.configuration.update', argv, target.id);
    if (type === AGENT) {
        await sendAgentRequest('agent.restart', argv);
    }
    return result;
}
