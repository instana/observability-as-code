import axios from 'axios';
import fs from 'fs';
import { globSync } from 'glob';
import { handleImport } from '../../handlers/import-config';

jest.mock('axios');
jest.mock('glob');
jest.mock('fs');
jest.mock('../../logger', () => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    level: 'info',
    isDebugEnabled: jest.fn(() => false)
}));

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedGlobSync = globSync as jest.MockedFunction<typeof globSync>;
const mockedFs = fs as jest.Mocked<typeof fs>;

const logger = require('../../logger');

const BASE_ARGV = {
    server: 'example.instana.com',
    token: 'test-token',
    type: 'com.ibm.instana.agent',
    include: 'agent-folder/**/*.yaml',
    'config-name': 'my-agent-config',
    debug: false
};

const FAKE_FILE_CONTENT = Buffer.from('config: value\n');
const CONFIG_URL = 'https://example.instana.com/api/fleet/configurations';

const created = (id: string, version: string) => ({ status: 200, data: { id, configuration_version: version } });
const listed = (id: string, name: string, version: string) => ({ configuration_id: id, name, version });

describe('handleImport', () => {
    let getMock: jest.Mock;
    let postMock: jest.Mock;
    let putMock: jest.Mock;
    let deleteMock: jest.Mock;

    beforeEach(() => {
        jest.clearAllMocks();
        process.env.INSTANA_SERVER = BASE_ARGV.server;
        process.env.INSTANA_API_TOKEN = BASE_ARGV.token;

        getMock = jest.fn();
        postMock = jest.fn();
        putMock = jest.fn();
        deleteMock = jest.fn();
        mockedAxios.create.mockReturnValue({ get: getMock, post: postMock, put: putMock, delete: deleteMock } as any);
        mockedAxios.isAxiosError.mockReturnValue(false);
        logger.isDebugEnabled.mockReturnValue(false);

        (mockedFs.readFileSync as jest.Mock).mockReturnValue(FAKE_FILE_CONTENT);
        mockedGlobSync.mockReturnValue(['agent-folder/config1.yaml', 'agent-folder/config2.yaml'] as any);
    });

    // ── Create without version (backend assigns it) ───────────────────────────

    test('POSTs a new configuration and uses the version the backend assigned', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue(created('new-cfg-id-123', '1.0.0'));

        await handleImport(BASE_ARGV);

        expect(postMock).toHaveBeenCalledTimes(1);
        const [url, body, opts] = postMock.mock.calls[0];
        expect(url).toBe(CONFIG_URL);
        expect(body.name).toBe('my-agent-config');
        expect(body.type).toBe('com.ibm.instana.agent');
        expect(body.version).toBe('1.0.0'); // placeholder, the backend requires a version on create
        expect(body.configuration.files).toHaveLength(2);
        expect(body.configuration.files[0].name).toBe('config1.yaml');
        expect(body.configuration.files[0].data).toBe(FAKE_FILE_CONTENT.toString('base64'));
        expect(opts.headers['Authorization']).toBe('apiToken test-token');
        expect(opts.headers['Content-Type']).toBe('application/json');
        expect(putMock).not.toHaveBeenCalled();
        expect(logger.info).toHaveBeenCalledWith(
            'Successfully created configuration "my-agent-config" (id=new-cfg-id-123, version=1.0.0): 200'
        );
    });

    test('creates a new entry with a new ID when the name already exists and never PUTs', async () => {
        getMock.mockResolvedValue({ data: [listed('old-id', 'my-agent-config', '1.0.0')] });
        postMock.mockResolvedValue(created('new-id', '1.1.0'));

        await handleImport(BASE_ARGV);

        expect(postMock).toHaveBeenCalledTimes(1);
        expect(postMock.mock.calls[0][1].version).toBe('1.1.0');
        expect(putMock).not.toHaveBeenCalled();
        expect(deleteMock).not.toHaveBeenCalled();
        expect(logger.info).toHaveBeenCalledWith(
            'Successfully created configuration "my-agent-config" (id=new-id, version=1.1.0): 200'
        );
    });

    test('sends the next minor of the highest existing version, compared numerically', async () => {
        getMock.mockResolvedValue({ data: [
            listed('a', 'my-agent-config', '1.9.0'),
            listed('b', 'my-agent-config', '1.10.0'),
            listed('c', 'other-config', '5.0.0')
        ] });
        postMock.mockResolvedValue(created('new-id', '1.11.0'));

        await handleImport(BASE_ARGV);

        expect(postMock.mock.calls[0][1].version).toBe('1.11.0');
    });

    // ── Backend compatibility: before and after the backend honours `version` on create ──

    test('old backend: ignores the requested version on create, the CLI sets it with one PUT', async () => {
        getMock
            .mockResolvedValueOnce({ data: [listed('old-id', 'my-agent-config', '1.0.0')] })
            .mockResolvedValueOnce({ data: [listed('new-id', 'my-agent-config', '3.0.0')] });
        postMock.mockResolvedValue(created('new-id', '1.1.0')); // backend assigned its own number
        putMock.mockResolvedValue({ status: 200, data: {} });

        await handleImport({ ...BASE_ARGV, 'config-version': '3.0.0' });

        expect(putMock).toHaveBeenCalledTimes(1);
    });

    test('new backend: honours the requested version on create, the CLI sends no PUT', async () => {
        getMock.mockResolvedValue({ data: [listed('old-id', 'my-agent-config', '1.0.0')] });
        postMock.mockResolvedValue(created('new-id', '3.0.0')); // backend used the requested number

        await handleImport({ ...BASE_ARGV, 'config-version': '3.0.0' });

        expect(postMock.mock.calls[0][1].version).toBe('3.0.0');
        expect(putMock).not.toHaveBeenCalled();
        expect(getMock).toHaveBeenCalledTimes(1);
    });

    test('new backend: repeated imports without a version never request an existing version', async () => {
        const stored: any[] = [];
        postMock.mockImplementation(async (_url: string, body: any) => {
            // a backend that honours `version` and rejects duplicates
            if (stored.some(c => c.name === body.name && c.version === body.version)) {
                throw new Error('409 duplicate');
            }
            stored.push({ configuration_id: `id-${stored.length}`, name: body.name, version: body.version });
            return created(`id-${stored.length - 1}`, body.version);
        });
        getMock.mockImplementation(async () => ({ data: stored }));

        await handleImport(BASE_ARGV);
        await handleImport(BASE_ARGV);
        await handleImport(BASE_ARGV);

        expect(stored.map(c => c.version)).toEqual(['1.0.0', '1.1.0', '1.2.0']);
        expect(putMock).not.toHaveBeenCalled();
    });

    test('imports identical content again as a new version', async () => {
        getMock.mockResolvedValue({ data: [{
            ...listed('old-id', 'my-agent-config', '1.0.0'),
            configuration: { files: [{ name: 'config1.yaml', data: FAKE_FILE_CONTENT.toString('base64') }] }
        }] });
        postMock.mockResolvedValue(created('new-id', '1.1.0'));

        await handleImport(BASE_ARGV);

        expect(postMock).toHaveBeenCalledTimes(1);
    });

    test('uses --config-name as the exact configuration name', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue(created('id', '1.0.0'));

        await handleImport({ ...BASE_ARGV, 'config-name': 'myExactName' });

        const [, body] = postMock.mock.calls[0];
        expect(body.name).toBe('myExactName');
    });

    // ── Explicit version ──────────────────────────────────────────────────────

    test('does not PUT when the backend already assigned the requested version', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue(created('id-1', '1.0.0'));

        await handleImport({ ...BASE_ARGV, 'config-version': '1.0.0' });

        expect(putMock).not.toHaveBeenCalled();
        expect(getMock).toHaveBeenCalledTimes(1);
    });

    test('PUTs the requested version to the newly created entry when the backend ignored it', async () => {
        getMock
            .mockResolvedValueOnce({ data: [listed('old-id', 'my-agent-config', '1.0.0')] })
            .mockResolvedValueOnce({ data: [listed('old-id', 'my-agent-config', '1.0.0'), listed('new-id', 'my-agent-config', '2.0.0')] });
        postMock.mockResolvedValue(created('new-id', '1.1.0'));
        putMock.mockResolvedValue({ status: 200, data: { id: 'new-id', configuration_version: '2.0.0' } });

        await handleImport({ ...BASE_ARGV, 'config-version': '2.0.0' });

        expect(postMock).toHaveBeenCalledTimes(1);
        expect(putMock).toHaveBeenCalledTimes(1);
        const [url, body, opts] = putMock.mock.calls[0];
        expect(url).toBe(`${CONFIG_URL}/new-id`); // the new entry, never the existing 'old-id'
        expect(body.version).toBe('2.0.0');
        expect(body.name).toBe('my-agent-config');
        expect(body.type).toBe('com.ibm.instana.agent');
        expect(body.configuration.files).toHaveLength(2);
        expect(opts.headers['Authorization']).toBe('apiToken test-token');
        expect(deleteMock).not.toHaveBeenCalled();
        expect(logger.info).toHaveBeenCalledWith(
            'Successfully created configuration "my-agent-config" (id=new-id, version=2.0.0): 200'
        );
    });

    test('URL-encodes the new ID in the PUT URL', async () => {
        getMock
            .mockResolvedValueOnce({ data: [] })
            .mockResolvedValueOnce({ data: [listed('a/b', 'my-agent-config', '2.0.0')] });
        postMock.mockResolvedValue(created('a/b', '1.0.0'));
        putMock.mockResolvedValue({ status: 200, data: {} });

        await handleImport({ ...BASE_ARGV, 'config-version': '2.0.0' });

        expect(putMock.mock.calls[0][0]).toBe(`${CONFIG_URL}/a%2Fb`);
    });

    test('fails before sending anything when the requested version already exists', async () => {
        getMock.mockResolvedValue({ data: [listed('old-id', 'my-agent-config', '2.0.0')] });

        await expect(handleImport({ ...BASE_ARGV, 'config-version': '2.0.0' })).rejects.toThrow(
            'Configuration "my-agent-config" version 2.0.0 already exists (id old-id). Versions are immutable.'
        );
        expect(postMock).not.toHaveBeenCalled();
        expect(putMock).not.toHaveBeenCalled();
    });

    test('allows the same version under a different configuration name', async () => {
        getMock
            .mockResolvedValueOnce({ data: [listed('other-id', 'other-config', '2.0.0')] })
            .mockResolvedValueOnce({ data: [listed('new-id', 'my-agent-config', '2.0.0')] });
        postMock.mockResolvedValue(created('new-id', '1.0.0'));
        putMock.mockResolvedValue({ status: 200, data: {} });

        await handleImport({ ...BASE_ARGV, 'config-version': '2.0.0' });

        expect(postMock).toHaveBeenCalledTimes(1);
    });

    test.each(['2', '1.2', 'v1.2.3', '1.2.3-beta', 'abc'])('rejects invalid --config-version %s', async (version) => {
        await expect(handleImport({ ...BASE_ARGV, 'config-version': version })).rejects.toThrow(
            '--config-version must look like 1.2.3'
        );
        expect(getMock).not.toHaveBeenCalled();
        expect(postMock).not.toHaveBeenCalled();
    });

    test('deletes the new entry and rethrows when setting the version fails', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue(created('new-id', '1.0.0'));
        const conflict = Object.assign(new Error('Conflict'), {
            isAxiosError: true,
            response: { status: 409, data: { message: 'duplicate' } }
        });
        putMock.mockRejectedValue(conflict);
        deleteMock.mockResolvedValue({ status: 200, data: {} });
        mockedAxios.isAxiosError.mockReturnValue(true);

        await expect(handleImport({ ...BASE_ARGV, 'config-version': '2.0.0' })).rejects.toThrow('Conflict');

        expect(deleteMock).toHaveBeenCalledTimes(1);
        expect(deleteMock.mock.calls[0][0]).toBe(`${CONFIG_URL}/new-id`);
        expect(deleteMock.mock.calls[0][1].headers['Authorization']).toBe('apiToken test-token');
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('set version 2.0.0 on configuration "my-agent-config"'));
        expect(logger.error).toHaveBeenCalledWith(
            'Nothing was imported under version 2.0.0. The new entry (id=new-id) was removed again.'
        );
    });

    test('reports the orphaned entry when the cleanup DELETE fails too', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue(created('new-id', '1.0.0'));
        putMock.mockRejectedValue(new Error('Server Error'));
        deleteMock.mockRejectedValue(new Error('Delete failed'));

        await expect(handleImport({ ...BASE_ARGV, 'config-version': '2.0.0' })).rejects.toThrow('Server Error');

        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('remove the new entry (id=new-id)'));
        expect(logger.error).toHaveBeenCalledWith(
            'Remove it manually: id new-id, name "my-agent-config". Nothing was imported under version 2.0.0.'
        );
    });

    test('throws when the stored version differs from the requested one after the PUT', async () => {
        getMock
            .mockResolvedValueOnce({ data: [] })
            .mockResolvedValueOnce({ data: [listed('new-id', 'my-agent-config', '2.0.1')] });
        postMock.mockResolvedValue(created('new-id', '1.0.0'));
        putMock.mockResolvedValue({ status: 200, data: {} });

        await expect(handleImport({ ...BASE_ARGV, 'config-version': '2.0.0' })).rejects.toThrow(
            'Version check failed: expected 2.0.0, backend has 2.0.1 (id new-id)'
        );
    });

    test('throws when the new entry is missing from the list after the PUT', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue(created('new-id', '1.0.0'));
        putMock.mockResolvedValue({ status: 200, data: {} });

        await expect(handleImport({ ...BASE_ARGV, 'config-version': '2.0.0' })).rejects.toThrow(
            'Version check failed: expected 2.0.0, backend has no entry (id new-id)'
        );
    });

    test('throws when the create response has no id or version', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue({ status: 200 });

        await expect(handleImport(BASE_ARGV)).rejects.toThrow(
            'Unexpected response to create: missing id or configuration_version'
        );
        expect(putMock).not.toHaveBeenCalled();
    });

    // ── Fail fast — multiple folders ──────────────────────────────────────────

    test('throws when --include matches files in different directories', async () => {
        mockedGlobSync.mockReturnValue([
            'agent1/config1.yaml',
            'agent2/config1.yaml'
        ] as any);

        await expect(handleImport(BASE_ARGV)).rejects.toThrow(
            'Only files from a single directory are supported'
        );
        expect(getMock).not.toHaveBeenCalled();
    });

    test('error message for multiple directories includes directory names', async () => {
        mockedGlobSync.mockReturnValue([
            'agent1/config1.yaml',
            'agent2/config1.yaml'
        ] as any);

        await expect(handleImport(BASE_ARGV)).rejects.toThrow('agent1');
    });

    test('throws when files are at different depths within the same root folder', async () => {
        mockedGlobSync.mockReturnValue([
            'agent1/config.yaml',
            'agent1/subdir/extra.yaml'
        ] as any);

        await expect(handleImport(BASE_ARGV)).rejects.toThrow(
            'Only files from a single directory are supported'
        );
        expect(getMock).not.toHaveBeenCalled();
    });

    test('throws when sibling agent folders share the same parent', async () => {
        mockedGlobSync.mockReturnValue([
            'agtsConf/agent1/config.yaml',
            'agtsConf/agent2/config.yaml'
        ] as any);

        await expect(handleImport(BASE_ARGV)).rejects.toThrow(
            'Only files from a single directory are supported'
        );
        expect(getMock).not.toHaveBeenCalled();
    });

    // ── Flags / connection ────────────────────────────────────────────────────

    test('uses INSTANA_SERVER and INSTANA_API_TOKEN env vars when flags omitted', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue(created('id', '1.0.0'));

        const argv = { type: 'com.ibm.instana.agent', include: 'agent-folder/**/*.yaml', 'config-name': 'myConfig', debug: false };
        await handleImport(argv);

        const [, , opts] = postMock.mock.calls[0];
        expect(opts.headers['Authorization']).toBe('apiToken test-token');
    });

    test('throws when server is missing from argv and env', async () => {
        delete process.env.INSTANA_SERVER;
        const argv = { token: 'tok', type: 'com.ibm.instana.agent', include: 'x/**/*.yaml', 'config-name': 'c', debug: false };
        await expect(handleImport(argv)).rejects.toThrow('Missing server');
    });

    test('throws when token is missing from argv and env', async () => {
        delete process.env.INSTANA_API_TOKEN;
        const argv = { server: 'example.com', type: 'com.ibm.instana.agent', include: 'x/**/*.yaml', 'config-name': 'c', debug: false };
        await expect(handleImport(argv)).rejects.toThrow('Missing API token');
    });

    test('throws when type is missing', async () => {
        const argv = { ...BASE_ARGV, type: undefined };
        await expect(handleImport(argv)).rejects.toThrow('Missing required parameter: --type');
    });

    test('throws when no files match pattern', async () => {
        mockedGlobSync.mockReturnValue([] as any);
        await expect(handleImport(BASE_ARGV)).rejects.toThrow(
            `No files matched pattern: ${BASE_ARGV.include}`
        );
    });

    // ── Error handling ────────────────────────────────────────────────────────

    test('throws and logs when GET fails', async () => {
        const axiosError = Object.assign(new Error('Unauthorized'), {
            isAxiosError: true,
            response: { status: 401, data: { message: 'unauthorized' } }
        });
        getMock.mockRejectedValue(axiosError);
        mockedAxios.isAxiosError.mockReturnValue(true);

        await expect(handleImport(BASE_ARGV)).rejects.toThrow('Unauthorized');
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('fetch existing configurations'));
        expect(postMock).not.toHaveBeenCalled();
    });

    test('throws and logs when POST fails', async () => {
        getMock.mockResolvedValue({ data: [] });
        const axiosError = Object.assign(new Error('Bad Request'), {
            isAxiosError: true,
            response: { status: 400, data: { message: 'invalid payload' } }
        });
        postMock.mockRejectedValue(axiosError);
        mockedAxios.isAxiosError.mockReturnValue(true);

        await expect(handleImport(BASE_ARGV)).rejects.toThrow('Bad Request');
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('create configuration "my-agent-config"'));
        expect(deleteMock).not.toHaveBeenCalled();
    });

    test('throws and logs on non-axios POST error', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockRejectedValue(new Error('Unexpected failure'));

        await expect(handleImport(BASE_ARGV)).rejects.toThrow('Unexpected failure');
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('create configuration "my-agent-config"'));
    });

    // ── API contract ──────────────────────────────────────────────────────────

    test('GET includes type as a query param', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue(created('id', '1.0.0'));

        await handleImport(BASE_ARGV);

        const [url, getOpts] = getMock.mock.calls[0];
        expect(url).toBe(CONFIG_URL);
        expect(getOpts.params).toEqual({ type: 'com.ibm.instana.agent' });
        expect(getOpts.headers['Authorization']).toBe('apiToken test-token');
    });

    test('handles list response with .items wrapper', async () => {
        getMock.mockResolvedValue({ data: { items: [] } });
        postMock.mockResolvedValue(created('id', '1.0.0'));

        await handleImport(BASE_ARGV);

        expect(postMock).toHaveBeenCalledTimes(1);
    });

    test('handles list response with bare array (no .items wrapper)', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue(created('id', '1.0.0'));

        await handleImport(BASE_ARGV);

        expect(postMock).toHaveBeenCalledTimes(1);
    });

    // ── Debug logging ─────────────────────────────────────────────────────────

    test('logs POST payload (base64 masked) and response via logger.debug when isDebugEnabled returns true', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue(created('new-id', '1.0.0'));
        logger.isDebugEnabled.mockReturnValue(true);

        await handleImport(BASE_ARGV);

        expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining('POST payload'));
        expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining('POST response'));
        const payloadLog = logger.debug.mock.calls.map((c: any[]) => c[0]).find((m: string) => m.startsWith('POST payload'));
        expect(payloadLog).toContain('<base64>');
        expect(payloadLog).not.toContain(FAKE_FILE_CONTENT.toString('base64'));
    });

    test('does not call logger.debug when isDebugEnabled returns false', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue(created('id', '1.0.0'));

        await handleImport(BASE_ARGV);

        expect(logger.debug).not.toHaveBeenCalled();
    });

    test('logs PUT payload and response via logger.debug when isDebugEnabled returns true', async () => {
        getMock
            .mockResolvedValueOnce({ data: [] })
            .mockResolvedValueOnce({ data: [listed('new-id', 'my-agent-config', '2.0.0')] });
        postMock.mockResolvedValue(created('new-id', '1.0.0'));
        putMock.mockResolvedValue({ status: 200, data: { configuration_version: '2.0.0' } });
        logger.isDebugEnabled.mockReturnValue(true);

        await handleImport({ ...BASE_ARGV, 'config-version': '2.0.0' });

        expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining('PUT payload'));
        expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining('PUT response'));
        const payloadLog = logger.debug.mock.calls.map((c: any[]) => c[0]).find((m: string) => m.startsWith('PUT payload'));
        expect(payloadLog).toContain('<base64>');
        expect(payloadLog).not.toContain(FAKE_FILE_CONTENT.toString('base64'));
    });
});
