import path from 'path';
import yargs from 'yargs';

/**
 * CLI Configuration Module
 * Contains all yargs command definitions and configurations
 */

const execName = (process as any).pkg
    ? path.basename(process.argv[0])
    : path.basename(process.argv[1]);

// Example texts for each command
const examplesForRestart = `
Examples:

Restart the agent instances:
  ${execName} restart --server example.com --token validToken --type agentType --tag key1=value1 --tag key2=value2
  ${execName} restart --type agentType --tag key1=value1 --tag key2=value2 (specify the server and token as environment variables using INSTANA_SERVER and INSTANA_API_TOKEN)
  ${execName} restart --type agentType --tag key1=value1 --debug
`;

const examplesForDeploy = `
Examples:

Deploy the agent component:
  ${execName} deploy --server example.com --token validToken --type agentType --tag key1=value1 --tag key2=value2 --configuration-id=configID
  ${execName} deploy --type agentType --tag key1=value1 --configuration-id=configID (specify the server and token as environment variables using INSTANA_SERVER and INSTANA_API_TOKEN)
  ${execName} deploy --type agentType --tag key1=value1 --configuration-id=configID --debug
`;

const examplesForImport = `
Examples:

Import agent or IDOT configurations. Every import creates a new version, existing versions are never changed:
  ${execName} import-config --server example.com --token validToken --type com.ibm.instana.agent --include "agent-folder/**/*.yaml" --config-name configName
  ${execName} import-config --type com.ibm.opentelemetrycollector --include "agent-folder/**/*.yaml" --config-name configName --config-version 2.0.0 (specify the server and token as environment variables using INSTANA_SERVER and INSTANA_API_TOKEN)

Without --config-version the backend assigns the next version (1.0.0, then 1.1.0, ...).
`;

const examplesForScript = `
Examples:

Import custom collector scripts (only .tar.gz files are supported):
  ${execName} import-script --server example.com --token validToken --include "collector-folder/**/*.tar.gz" --script-name scriptName --script-version scriptVersion --script-desc "Script description"
  ${execName} import-script --include "collector-folder/**/*.tar.gz" --script-name scriptName --script-version scriptVersion (specify the server and token as environment variables using INSTANA_SERVER and INSTANA_API_TOKEN)
`;

const examplesForUpdate = `
Examples:

Update the agent configuration:
  ${execName} update-config --server example.com --token validToken --type agentType --tag key1=value1 --tag key2=value2 --configuration-id=configID
  ${execName} update-config --type agentType --tag key1=value1 --configuration-id=configID (specify the server and token as environment variables using INSTANA_SERVER and INSTANA_API_TOKEN)
  ${execName} update-config --type agentType --tag key1=value1 --configuration-id=configID --debug
`;

const examplesForApply = `
Examples:

Apply a stored configuration version to the agents selected by tags:
  ${execName} apply-config --server example.com --token validToken --type com.ibm.instana.agent --tag key1=value1 --config-name configName --config-version 1.2.0
  ${execName} apply-config --type com.ibm.instana.customcollector --tag hostname=host.example.com --config-name configName --config-version 1.2.0 (specify the server and token as environment variables using INSTANA_SERVER and INSTANA_API_TOKEN)

What is sent depends on the type:
  com.ibm.instana.agent             update the configuration
  com.ibm.opentelemetrycollector    update the configuration
  com.ibm.instana.customcollector   update the configuration if the host already has this configuration,
                                    otherwise deploy it. Needs --tag hostname=<fqdn>.

The request is only accepted by the backend, the command does not wait for the result and does not
restart anything. Use "${execName} restart" if the agent has to be restarted.

Use "${execName} list-configs" to see the configuration names and versions.
`;

const examplesForList = `
Examples:

List configurations:
  ${execName} list-configs --server example.com --token validToken --type agentType
  ${execName} list-configs --type agentType (specify the server and token as environment variables using INSTANA_SERVER and INSTANA_API_TOKEN)
  ${execName} list-configs --server example.com --token validToken --configuration-id=-FL1OxD0TIeT8kYFisTUzQ
  ${execName} list-configs --server example.com --token validToken --type agentType --config-name="Config Name"
  ${execName} list-configs --server example.com --token validToken --type agentType --debug
`;

const examplesForTagSet = `
Examples:

Add or update a tag on all custom collectors tagged with env=staging:
  ${execName} set-tag team=sre --server example.com --token validToken --type com.ibm.instana.customcollector --tag env=staging

Delete a tag by setting its value to empty:
  ${execName} set-tag team= --type com.ibm.instana.customcollector --tag env=staging (specify the server and token as environment variables using INSTANA_SERVER and INSTANA_API_TOKEN)

Apply multiple tag changes at once:
  ${execName} set-tag team=sre region=us-east --type com.ibm.instana.customcollector --tag env=staging --tag dc=prod
`;

const examplesForDelete = `
Examples:

Delete a configuration by ID:
  ${execName} delete-config --server example.com --token validToken --configuration-id GFpAam4PQumpQWikc_jwEg
  ${execName} delete-config --configuration-id GFpAam4PQumpQWikc_jwEg (specify the server and token as environment variables using INSTANA_SERVER and INSTANA_API_TOKEN)

Delete one version by name:
  ${execName} delete-config --type com.ibm.instana.agent --config-name configName --config-version 1.2.0

Delete all versions of a name (needs --yes):
  ${execName} delete-config --type com.ibm.instana.agent --config-name configName --yes

Tip: use "${execName} list-configs" to find the configuration ID.
`;

export function configureCLI(handlers: {
    handleRestart: (argv: any) => Promise<void>;
    handleDeploy: (argv: any) => Promise<void>;
    handleUpdate: (argv: any) => Promise<void>;
    handleApply: (argv: any) => Promise<any>;
    handleList: (argv: any) => Promise<any>;
    handleTag: (argv: any) => Promise<any>;
    handleImport: (argv: any) => Promise<void>;
    handleDelete: (argv: any) => Promise<any>;
    handleScript: (argv: any) => Promise<void>;
}) {
    return yargs
        .scriptName(execName)
        .wrap(160)
        .usage(`The Instana CLI for agent fleet management\n\nUsage: ${execName} <command> <options>`)
        // Agent lifecycle commands
        .command(
            'import-config',
            'Import agent or IDOT configuration files and save them to the Instana backend',
            (yargs) => {
                return yargs
                    .option('server', {
                        alias: 'S',
                        describe: 'Address of an environment',
                        type: 'string',
                        demandOption: false
                    })
                    .option('token', {
                        alias: 't',
                        describe: 'API token for authenticating agent requests',
                        type: 'string',
                        demandOption: false
                    })
                    .option('type', {
                        alias: 'y',
                        describe: 'Agent type, allowed values (com.ibm.opentelemetrycollector, com.ibm.instana.agent, com.ibm.instana.customcollector)',
                        type: 'string',
                        demandOption: true
                    })
                    .option('include', {
                        alias: 'i',
                        describe: 'Folder or glob pattern to match configuration files to import, e.g. "agent-folder/**/*.yaml"',
                        type: 'string',
                        demandOption: true
                    })
                    .option('config-name', {
                        alias: 'n',
                        describe: 'Configuration name',
                        type: 'string',
                        demandOption: true
                    })
                    .option('config-version', {
                        alias: 'V',
                        describe: 'Explicit version (optional, default: assigned by the backend). Fails if it already exists.',
                        type: 'string',
                        demandOption: false
                    })
                    .option('debug', {
                        alias: 'd',
                        describe: 'Enable debug mode',
                        type: 'boolean',
                        default: false
                    })
                    .epilog(examplesForImport);
            }, handlers.handleImport)
        .command(
            'import-script',
            'Import custom collector script files and save them to the Instana backend',
            (yargs) => {
                return yargs
                    .option('server', {
                        alias: 'S',
                        describe: 'Address of an environment',
                        type: 'string',
                        demandOption: false
                    })
                    .option('token', {
                        alias: 't',
                        describe: 'API token for authenticating agent requests',
                        type: 'string',
                        demandOption: false
                    })
                    .option('include', {
                        alias: 'i',
                        describe: 'Path or glob pattern of the script archive (.tar.gz only) to import, must match exactly one file, e.g. "collector-folder/*.tar.gz"',
                        type: 'string',
                        demandOption: true
                    })
                    .option('script-name', {
                        alias: 'n',
                        describe: 'Script name',
                        type: 'string',
                        demandOption: true
                    })
                    .option('script-version', {
                        alias: 'V',
                        describe: 'Script version',
                        type: 'string',
                        demandOption: true
                    })
                    .option('script-desc', {
                        alias: 'D',
                        describe: 'Script description',
                        type: 'string',
                        demandOption: false
                    })
                    .option('debug', {
                        alias: 'd',
                        describe: 'Enable debug mode',
                        type: 'boolean',
                        default: false
                    })
                    .epilog(examplesForScript);
            }, handlers.handleScript)
        .command(
            'deploy',
            'Deploy the agent component',
            (yargs) => {
                return yargs
                    .option('server', {
                        alias: 'S',
                        describe: 'Address of an environment',
                        type: 'string',
                        demandOption: false
                    })
                    .option('token', {
                        alias: 't',
                        describe: 'API token for authenticating agent requests',
                        type: 'string',
                        demandOption: false
                    })
                    .option('type', {
                        alias: 'y',
                        describe: 'Agent type, allowed values (com.ibm.opentelemetrycollector, com.ibm.instana.agent, com.ibm.instana.customcollector)',
                        type: 'string',
                        demandOption: true
                    })
                    .option('tag', {
                        alias: 'T',
                        describe: 'Tags in the format key=value, can be specified multiple times',
                        type: 'array',
                        demandOption: true
                    })
                    .option('debug', {
                        alias: 'd',
                        describe: 'Enable debug mode',
                        type: 'boolean',
                        default: false
                    })
                    .option('configuration-id', {
                        alias: 'c',
                        describe: 'Configuration ID',
                        type: 'string',
                        demandOption: true
                    })
                    .epilog(examplesForDeploy);
            }, handlers.handleDeploy)
        .command(
            'restart',
            'Restart the agent instances',
            (yargs) => {
                return yargs
                    .option('server', {
                        alias: 'S',
                        describe: 'Address of an environment',
                        type: 'string',
                        demandOption: false
                    })
                    .option('token', {
                        alias: 't',
                        describe: 'API token for authenticating agent requests',
                        type: 'string',
                        demandOption: false
                    })
                    .option('type', {
                        alias: 'y',
                        describe: 'Agent type, allowed values (com.ibm.opentelemetrycollector, com.ibm.instana.agent, com.ibm.instana.customcollector)',
                        type: 'string',
                        demandOption: true
                    })
                    .option('tag', {
                        alias: 'T',
                        describe: 'Tags in the format key=value, can be specified multiple times',
                        type: 'array',
                        demandOption: true
                    })
                    .option('debug', {
                        alias: 'd',
                        describe: 'Enable debug mode',
                        type: 'boolean',
                        default: false
                    })
                    .epilog(examplesForRestart);
            }, handlers.handleRestart)
        .command(
            'update-config',
            'Update the agent configuration',
            (yargs) => {
                return yargs
                    .option('server', {
                        alias: 'S',
                        describe: 'Address of an environment',
                        type: 'string',
                        demandOption: false
                    })
                    .option('token', {
                        alias: 't',
                        describe: 'API token for authenticating agent requests',
                        type: 'string',
                        demandOption: false
                    })
                    .option('type', {
                        alias: 'y',
                        describe: 'Agent type, allowed values (com.ibm.opentelemetrycollector, com.ibm.instana.agent, com.ibm.instana.customcollector)',
                        type: 'string',
                        demandOption: true
                    })
                    .option('tag', {
                        alias: 'T',
                        describe: 'Tags in the format key=value, can be specified multiple times',
                        type: 'array',
                        demandOption: true
                    })
                    .option('debug', {
                        alias: 'd',
                        describe: 'Enable debug mode',
                        type: 'boolean',
                        default: false
                    })
                    .option('configuration-id', {
                        alias: 'c',
                        describe: 'Configuration ID',
                        type: 'string',
                        demandOption: true
                    })
                    .epilog(examplesForUpdate);
            }, handlers.handleUpdate)
        .command(
            'apply-config',
            'Apply a stored configuration version to agents selected by tags',
            (yargs) => {
                return yargs
                    .option('server', {
                        alias: 'S',
                        describe: 'Address of an environment',
                        type: 'string',
                        demandOption: false
                    })
                    .option('token', {
                        alias: 't',
                        describe: 'API token for authenticating agent requests',
                        type: 'string',
                        demandOption: false
                    })
                    .option('type', {
                        alias: 'y',
                        describe: 'Agent type, allowed values (com.ibm.opentelemetrycollector, com.ibm.instana.agent, com.ibm.instana.customcollector)',
                        type: 'string',
                        demandOption: true
                    })
                    .option('tag', {
                        alias: 'T',
                        describe: 'Tags in the format key=value, can be specified multiple times. Selects the agents.',
                        type: 'array',
                        demandOption: true
                    })
                    .option('config-name', {
                        alias: 'n',
                        describe: 'Configuration name',
                        type: 'string',
                        demandOption: true
                    })
                    .option('config-version', {
                        alias: 'V',
                        describe: 'Configuration version',
                        type: 'string',
                        demandOption: true
                    })
                    .option('debug', {
                        alias: 'd',
                        describe: 'Enable debug mode',
                        type: 'boolean',
                        default: false
                    })
                    .epilog(examplesForApply);
            }, handlers.handleApply)
        // Configuration commands
        .command(
            'list-configs',
            'List configurations',
            (yargs) => {
                return yargs
                    .option('server', {
                        alias: 'S',
                        describe: 'Address of an environment',
                        type: 'string',
                        demandOption: false
                    })
                    .option('token', {
                        alias: 't',
                        describe: 'API token for authenticating agent requests',
                        type: 'string',
                        demandOption: false
                    })
                    .option('type', {
                        alias: 'y',
                        describe: 'Agent type, allowed values (com.ibm.opentelemetrycollector, com.ibm.instana.agent, com.ibm.instana.customcollector). Required unless --configuration-id is provided.',
                        type: 'string',
                        demandOption: false
                    })
                    .option('debug', {
                        alias: 'd',
                        describe: 'Enable debug mode',
                        type: 'boolean',
                        default: false
                    })
                    .option('configuration-id', {
                        alias: 'c',
                        describe: 'Configuration ID',
                        type: 'string',
                        demandOption: false
                    })
                    .option('config-name', {
                        alias: 'n',
                        describe: 'Configuration name',
                        type: 'string',
                        demandOption: false
                    })
                    .check((argv) => {
                        if (argv['configuration-id'] && argv['config-name']) {
                            throw new Error('--configuration-id and --config-name are mutually exclusive');
                        }
                        if (!argv['configuration-id'] && !argv.type) {
                            throw new Error('--type is required unless --configuration-id is provided');
                        }
                        return true;
                    })
                    .epilog(examplesForList);
            }, handlers.handleList)
        // Tag management commands
        .command(
            'set-tag <tags..>',
            'Add, update, or delete tags on agent instances selected by --tag',
            (yargs) => {
                return yargs
                    .positional('tags', {
                        describe: 'Tags to apply: use key=value to add/update, key= (empty value) to delete. One or more pairs required.',
                        type: 'string'
                    })
                    .option('server', {
                        alias: 'S',
                        describe: 'Address of an environment',
                        type: 'string',
                        demandOption: false
                    })
                    .option('token', {
                        alias: 't',
                        describe: 'API token for authenticating agent requests',
                        type: 'string',
                        demandOption: false
                    })
                    .option('type', {
                        alias: 'y',
                        describe: 'Agent type, allowed values (com.ibm.opentelemetrycollector, com.ibm.instana.agent, com.ibm.instana.customcollector)',
                        type: 'string',
                        demandOption: true
                    })
                    .option('tag', {
                        alias: 'T',
                        describe: 'Selector tag in key=value format. Targets only agents that match all supplied tags. Can be specified multiple times.',
                        type: 'array',
                        demandOption: true
                    })
                    .option('debug', {
                        alias: 'd',
                        describe: 'Enable debug mode',
                        type: 'boolean',
                        default: false
                    })
                    .epilog(examplesForTagSet);
            }, handlers.handleTag)
        .command(
            'delete-config',
            'Delete a configuration',
            (yargs) => {
                return yargs
                    .option('server', {
                        alias: 'S',
                        describe: 'Address of an environment',
                        type: 'string',
                        demandOption: false
                    })
                    .option('token', {
                        alias: 't',
                        describe: 'API token for authenticating agent requests',
                        type: 'string',
                        demandOption: false
                    })
                    .option('debug', {
                        alias: 'd',
                        describe: 'Enable debug mode',
                        type: 'boolean',
                        default: false
                    })
                    .option('configuration-id', {
                        alias: 'c',
                        describe: 'Configuration ID. Use list-configs to find the ID. Alternative to --config-name.',
                        type: 'string',
                        demandOption: false
                    })
                    .option('type', {
                        alias: 'y',
                        describe: 'Agent type, required with --config-name (com.ibm.opentelemetrycollector, com.ibm.instana.agent, com.ibm.instana.customcollector)',
                        type: 'string',
                        demandOption: false
                    })
                    .option('config-name', {
                        alias: 'n',
                        describe: 'Configuration name. Without --config-version, all versions of this name are deleted.',
                        type: 'string',
                        demandOption: false
                    })
                    .option('config-version', {
                        alias: 'V',
                        describe: 'Version to delete, used with --config-name',
                        type: 'string',
                        demandOption: false
                    })
                    .option('yes', {
                        describe: 'Confirm deleting all versions of --config-name',
                        type: 'boolean',
                        default: false
                    })
                    .check((argv) => {
                        if (argv['configuration-id'] && (argv['config-name'] || argv['config-version'])) {
                            throw new Error('--configuration-id cannot be combined with --config-name or --config-version');
                        }
                        if (!argv['configuration-id'] && !argv['config-name']) {
                            throw new Error('Specify --configuration-id, or --config-name to delete by name');
                        }
                        if (argv['config-version'] && !argv['config-name']) {
                            throw new Error('--config-version needs --config-name');
                        }
                        if (argv['config-name'] && !argv.type) {
                            throw new Error('--type is required with --config-name');
                        }
                        return true;
                    })
                    .epilog(examplesForDelete);
            }, handlers.handleDelete)
        .demandCommand(1, 'You need at least one command before moving on')
        .help()
        .alias('help', 'h')
        .version()
        .alias('version', 'v')
        .strict()
        .parse();
}
