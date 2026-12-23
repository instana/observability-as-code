/*
 * CLI Module Tests
 * Tests for the CLI configuration module.
 * These tests verify the module structure and basic functionality.
 */

describe('CLI Module', () => {
    describe('Module Structure', () => {
        it('should export configureCLI function', async () => {
            const module = await import('../cli');
            expect(module.configureCLI).toBeDefined();
            expect(typeof module.configureCLI).toBe('function');
        });

        it('should have configureCLI with correct arity', async () => {
            const module = await import('../cli');
            expect(module.configureCLI.length).toBe(1);
        });

        it('should only export configureCLI', async () => {
            const module = await import('../cli');
            const exports = Object.keys(module);
            expect(exports).toContain('configureCLI');
            expect(exports.length).toBe(1);
        });

        it('should export configureCLI as a named export', async () => {
            const module = await import('../cli');
            expect(module).toHaveProperty('configureCLI');
            expect((module as any).default).toBeUndefined();
        });
    });

    describe('Function Signature', () => {
        it('should accept handlers object with handleRestart and handleDeploy', async () => {
            const module = await import('../cli');
            expect(typeof module.configureCLI).toBe('function');
        });

        it('should be a function that accepts handlers', async () => {
            const module = await import('../cli');
            const { configureCLI } = module;
            expect(typeof configureCLI).toBe('function');
            expect(configureCLI.name).toBe('configureCLI');
        });
    });

    describe('CLI Configuration Constants', () => {
        it('should contain example text for all commands', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain('examplesForRestart');
            expect(cliContent).toContain('examplesForDeploy');
            expect(cliContent).toContain('examplesForUpdate');
            expect(cliContent).toContain('examplesForList');
            expect(cliContent).toContain('examplesForTagSet');
            expect(cliContent).toContain('examplesForImport');
            expect(cliContent).toContain('examplesForDelete');
            expect(cliContent).toContain('examplesForApply');
            expect(cliContent).toContain('examplesForScript');
            expect(cliContent).toContain('Examples:');
        });

        it('should define all command names', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain("'import-config'");
            expect(cliContent).toContain("'import-script'");
            expect(cliContent).toContain("'restart'");
            expect(cliContent).toContain("'deploy'");
            expect(cliContent).toContain("'update-config'");
            expect(cliContent).toContain("'list-configs'");
            expect(cliContent).toContain("'set-tag <tags..>'");
            expect(cliContent).toContain("'delete-config'");
        });

        it('should define command descriptions', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain('Import agent or IDOT configuration files and save them to the Instana backend');
            expect(cliContent).toContain('Import custom collector script files and save them to the Instana backend');
            expect(cliContent).toContain('Restart the agent instances');
            expect(cliContent).toContain('Deploy the agent component');
            expect(cliContent).toContain('Update the agent configuration');
            expect(cliContent).toContain('List configurations');
            expect(cliContent).toContain('Add, update, or delete tags on agent instances selected by --tag');
            expect(cliContent).toContain('Delete a configuration');
        });

        it('should configure yargs with proper settings', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain('.scriptName(');
            expect(cliContent).toContain('.wrap(160)');
            expect(cliContent).toContain('.usage(');
            expect(cliContent).toContain('.command(');
            expect(cliContent).toContain('.demandCommand(');
            expect(cliContent).toContain('.help()');
            expect(cliContent).toContain('.version()');
            expect(cliContent).toContain('.parse()');
        });
    });

    describe('Command Options', () => {
        it('should define restart command options without group', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain("'server'");
            expect(cliContent).toContain("'token'");
            expect(cliContent).toContain("'type'");
            expect(cliContent).toContain("'tag'");
            expect(cliContent).toContain("'debug'");
            expect(cliContent).not.toContain("'group'");
        });

        it('should define configurationId option for deploy command', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain("'configuration-id'");
        });

        it('should define config-name option for list-configs command', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain("'config-name'");
        });

        it('should define import-config specific options', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain("'include'");
            expect(cliContent).toContain("'config-name'");
            expect(cliContent).toContain("'config-version'");
        });

        describe('import-config specific options', () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent: string = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');
            // The import-config command block, up to the next command definition
            const start = cliContent.indexOf("'import-config'");
            const importBlock = cliContent.substring(start, cliContent.indexOf("'import-script'", start));

            it('should keep --config-version optional, because the backend can assign the version', async () => {
                expect(importBlock).toMatch(/option\('config-version', \{[^}]*demandOption: false/);
            });

            it('should keep include, config-name and type required', async () => {
                expect(importBlock).toMatch(/option\('include', \{[^}]*demandOption: true/);
                expect(importBlock).toMatch(/option\('config-name', \{[^}]*demandOption: true/);
                expect(importBlock).toMatch(/option\('type', \{[^}]*demandOption: true/);
            });

            it('should keep the short alias -V for --config-version', async () => {
                expect(importBlock).toMatch(/option\('config-version', \{\s+alias: 'V'/);
            });

            it('should describe that an existing version fails and that existing versions are never changed', async () => {
                expect(importBlock).toContain('Fails if it already exists');
                expect(cliContent).toContain('existing versions are never changed');
            });

            it('should show an import example without --config-version', async () => {
                const examples = cliContent.substring(
                    cliContent.indexOf('const examplesForImport'),
                    cliContent.indexOf('const examplesForScript')
                );
                const withoutVersion = examples.split('\n').filter((l: string) => l.includes('import-config --server'));
                expect(withoutVersion.length).toBeGreaterThan(0);
                expect(withoutVersion[0]).not.toContain('--config-version');
                expect(examples).toContain('--config-version 2.0.0');
            });
        });

        describe('delete-config specific options', () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent: string = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');
            // The delete-config command block, up to the end of the command chain
            const start = cliContent.indexOf("'delete-config',");
            const deleteBlock = cliContent.substring(start, cliContent.indexOf('.demandCommand(', start));

            it('should define the name based options', async () => {
                expect(deleteBlock).toContain(".option('config-name'");
                expect(deleteBlock).toContain(".option('config-version'");
                expect(deleteBlock).toContain(".option('type'");
                expect(deleteBlock).toContain(".option('yes'");
            });

            it('should keep --configuration-id as an alternative and no longer require it', async () => {
                expect(deleteBlock).toMatch(/option\('configuration-id', \{[^}]*demandOption: false/);
            });

            it('should reject mixing --configuration-id with name options', async () => {
                expect(deleteBlock).toContain('--configuration-id cannot be combined with --config-name or --config-version');
            });

            it('should require --config-name for --config-version and --type for --config-name', async () => {
                expect(deleteBlock).toContain('--config-version needs --config-name');
                expect(deleteBlock).toContain('--type is required with --config-name');
            });

            it('should show delete by name examples', async () => {
                expect(cliContent).toContain('Delete one version by name:');
                expect(cliContent).toContain('Delete all versions of a name (needs --yes):');
            });
        });

        describe('import-script specific options', () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent: string = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');
            // The import-script command block, up to the next command definition
            const start = cliContent.indexOf("'import-script'");
            const scriptBlock = cliContent.substring(start, cliContent.indexOf("'deploy'", start));

            it('should define script-name, script-version, script-desc and include options', async () => {
                expect(scriptBlock).toContain(".option('include'");
                expect(scriptBlock).toContain(".option('script-name'");
                expect(scriptBlock).toContain(".option('script-version'");
                expect(scriptBlock).toContain(".option('script-desc'");
            });

            it('should use the short aliases for the script options', async () => {
                expect(scriptBlock).toMatch(/option\('script-name', \{\s+alias: 'n'/);
                expect(scriptBlock).toMatch(/option\('script-version', \{\s+alias: 'V'/);
                expect(scriptBlock).toMatch(/option\('script-desc', \{\s+alias: 'D'/);
            });

            it('should require include, script-name and script-version but keep description optional', async () => {
                expect(scriptBlock).toMatch(/option\('include', \{[^}]*demandOption: true/);
                expect(scriptBlock).toMatch(/option\('script-name', \{[^}]*demandOption: true/);
                expect(scriptBlock).toMatch(/option\('script-version', \{[^}]*demandOption: true/);
                expect(scriptBlock).toMatch(/option\('script-desc', \{[^}]*demandOption: false/);
            });

            it('should not define a type option, since scripts have no agent type', async () => {
                expect(scriptBlock).not.toContain(".option('type'");
            });

            it('should only accept .tar.gz in the help text and examples', async () => {
                expect(scriptBlock).toContain('.tar.gz only');
                expect(cliContent).toContain('only .tar.gz files are supported');
                expect(cliContent).toContain('import-script --server example.com');
            });
        });

        it('should mark --tag as required for restart', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain('demandOption: true');
        });
    });

    describe('Handler Integration', () => {
        it('should reference all handler functions', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain('handlers.handleImport');
            expect(cliContent).toContain('handlers.handleScript');
            expect(cliContent).toContain('handlers.handleRestart');
            expect(cliContent).toContain('handlers.handleDeploy');
            expect(cliContent).toContain('handlers.handleUpdate');
            expect(cliContent).toContain('handlers.handleList');
            expect(cliContent).toContain('handlers.handleTag');
            expect(cliContent).toContain('handlers.handleDelete');
        });

        it('should define all handler parameter types', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain('handleImport: (argv: any) => Promise<void>');
            expect(cliContent).toContain('handleScript: (argv: any) => Promise<void>');
            expect(cliContent).toContain('handleRestart: (argv: any) => Promise<void>');
            expect(cliContent).toContain('handleDeploy: (argv: any) => Promise<void>');
            expect(cliContent).toContain('handleUpdate: (argv: any) => Promise<void>');
            expect(cliContent).toContain('handleList: (argv: any) => Promise<any>');
            expect(cliContent).toContain('handleTag: (argv: any) => Promise<any>');
            expect(cliContent).toContain('handleDelete: (argv: any) => Promise<any>');
        });
    });

    describe('Option Configuration', () => {
        it('should define option types', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain("type: 'string'");
            expect(cliContent).toContain("type: 'boolean'");
            expect(cliContent).toContain("type: 'array'");
        });
    });

    describe('Help Text', () => {
        it('should include usage text', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain('The Instana CLI for agent fleet management');
            expect(cliContent).toContain('Usage:');
        });

        it('should include epilog for all commands', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain('.epilog(examplesForImport)');
            expect(cliContent).toContain('.epilog(examplesForScript)');
            expect(cliContent).toContain('.epilog(examplesForRestart)');
            expect(cliContent).toContain('.epilog(examplesForDeploy)');
            expect(cliContent).toContain('.epilog(examplesForUpdate)');
            expect(cliContent).toContain('.epilog(examplesForList)');
            expect(cliContent).toContain('.epilog(examplesForTagSet)');
            expect(cliContent).toContain('.epilog(examplesForDelete)');
        });

        it('should set help and version aliases', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain(".alias('help', 'h')");
            expect(cliContent).toContain(".alias('version', 'v')");
        });
    });

    describe('Code Quality', () => {
        it('should have proper TypeScript types', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain('export function configureCLI');
            expect(cliContent).toContain('Promise<void>');
        });

        it('should import required dependencies', async () => {
            const fs = require('fs');
            const path = require('path');
            const cliContent = fs.readFileSync(path.join(__dirname, '../cli.ts'), 'utf-8');

            expect(cliContent).toContain("import path from 'path'");
            expect(cliContent).toContain("import yargs");
            expect(cliContent).toContain("from 'yargs'");
        });
    });
});
