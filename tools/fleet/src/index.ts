#!/usr/bin/env node

import { configureCLI } from './cli';
import { handleApply } from './handlers/apply-config';
import { handleDelete } from './handlers/delete';
import { handleDeploy } from './handlers/deploy';
import { handleImport } from './handlers/import-config';
import { handleList } from './handlers/list';
import { handleRestart } from './handlers/restart';
import { handleScript } from './handlers/import-script';
import { handleTag } from './handlers/tag-set';
import { handleUpdate } from './handlers/update';
// Wire CLI commands
configureCLI({
    handleRestart,
    handleDeploy,
    handleUpdate,
    handleApply,
    handleList,
    handleTag,
    handleImport,
    handleDelete,
    handleScript
});
