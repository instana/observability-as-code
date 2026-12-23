# instana-fleet hotfix

What changed in the `instana-fleet` CLI (`tools/fleet`) and how to use it.

## Changes

| # | Command                          | Change                                                                                   |
|---|----------------------------------|------------------------------------------------------------------------------------------|
| 1 | `import-config`                  | Every import creates a new version with a new ID. Existing versions are never changed.   | 
| 2 | `import-config --config-version` | Optional explicit version. Fails if it already exists.                                   | 
| 3 | `delete-config`                  | Delete one version or all versions of a name, by name. `--configuration-id` still works. | 
| 4 | `apply-config` (new)             | Apply a stored version, chosen by name and version, to the agents selected by tags.      |

`update-config`, `deploy` and `restart` are unchanged and keep working. `apply-config` is an addition.

## How to use it

Set the connection once, instead of passing `--token` on each command:

```bash
export INSTANA_SERVER=<your-instana-server>
export INSTANA_API_TOKEN=<your-api-token>
```

### 1. Import a configuration (new version every time)

```bash
# the backend assigns the version (1.0.0, then 1.1.0, ...)
instana-fleet import-config --type com.ibm.instana.agent \
  --include "agent-folder/**/*.yaml" --config-name production-agent-cfg

# set the version yourself
instana-fleet import-config --type com.ibm.instana.agent \
  --include "agent-folder/**/*.yaml" --config-name production-agent-cfg --config-version 2.0.0
```

- A new version contains only the files matched by `--include`. Files of earlier versions are not carried over.
- An existing name and version is rejected. Versions are immutable.
- Re-running an import with the same name and version used to say "already up to date". It now fails.
- Importing identical content again creates another version. The CLI does not compare content.

### 2. List what exists

```bash
instana-fleet list-configs --type com.ibm.instana.agent
```

### 3. Delete

```bash
# one version, no confirmation needed
instana-fleet delete-config --type com.ibm.instana.agent --config-name production-agent-cfg --config-version 1.2.0

# every version of a name, needs --yes
instana-fleet delete-config --type com.ibm.instana.agent --config-name production-agent-cfg --yes

# by ID, as before
instana-fleet delete-config --configuration-id <id>
```

- `--configuration-id` cannot be combined with `--config-name` or `--config-version`.
- An unknown name or version fails before anything is deleted. The message lists the existing names or versions.
- With `--yes`, a failing version does not stop the others. The command reports how many failed.
- The backend refuses to delete a configuration that is still assigned to a host (409).
- Version lists in messages and the delete order follow the order the backend returns.

### 4. Apply

```bash
# Instana agent or OpenTelemetry collector: any tag that selects the agents
instana-fleet apply-config --type com.ibm.instana.agent --tag env=prod \
  --config-name production-agent-cfg --config-version 1.2.0

# extension (custom collector): needs the host name as a tag
instana-fleet apply-config --type com.ibm.instana.customcollector --tag hostname=host1.example.com \
  --config-name my-collector --config-version 1.2.0
```

| Type                              | Request sent                                                                                                                |
|-----------------------------------|-----------------------------------------------------------------------------------------------------------------------------|
| `com.ibm.instana.agent`           | `agent.configuration.update`                                                                                                |
| `com.ibm.opentelemetrycollector`  | `agent.configuration.update`                                                                                                |
| `com.ibm.instana.customcollector` | `agent.configuration.update` if the host has an assignment for any version of this name, otherwise `agent.component.deploy` |

- `--config-name` and `--config-version` are both required. The version must match exactly. There is no `--latest`.
- The command returns when the backend accepts the request. It does not wait for the result.
- It does not restart anything. Run `instana-fleet restart` when an agent has to be restarted.