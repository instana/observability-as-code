import axios from 'axios';
import fs from 'fs';
import { globSync } from 'glob';
import { handleScript } from '../../handlers/import-script';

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
    include: 'collector/*.tar.gz',
    'script-name': 'my-script',
    'script-version': '1.0.0',
    debug: false
};

const FAKE_FILE_CONTENT = Buffer.from('fake-archive');
const FAKE_FILE_BASE64 = FAKE_FILE_CONTENT.toString('base64');

describe('handleScript', () => {
    let getMock: jest.Mock;
    let postMock: jest.Mock;
    let putMock: jest.Mock;

    beforeEach(() => {
        jest.clearAllMocks();
        process.env.INSTANA_SERVER = BASE_ARGV.server;
        process.env.INSTANA_API_TOKEN = BASE_ARGV.token;

        getMock = jest.fn();
        postMock = jest.fn();
        putMock = jest.fn();
        mockedAxios.create.mockReturnValue({ get: getMock, post: postMock, put: putMock } as any);
        mockedAxios.isAxiosError.mockReturnValue(false);

        mockedGlobSync.mockReturnValue(['collector/testingContainer.tar.gz'] as any);
        (mockedFs.readFileSync as jest.Mock).mockReturnValue(FAKE_FILE_CONTENT);
        (logger.isDebugEnabled as jest.Mock).mockReturnValue(false);
    });

    // ── Local validation ──────────────────────────────────────────────────────

    test('throws when no file matches the pattern', async () => {
        mockedGlobSync.mockReturnValue([] as any);

        await expect(handleScript(BASE_ARGV)).rejects.toThrow('No files matched pattern: collector/*.tar.gz');
        expect(getMock).not.toHaveBeenCalled();
    });

    test('throws when more than one file matches', async () => {
        mockedGlobSync.mockReturnValue(['collector/a.tar.gz', 'collector/b.tar.gz'] as any);

        await expect(handleScript(BASE_ARGV)).rejects.toThrow('matched 2 files');
        expect(getMock).not.toHaveBeenCalled();
    });

    test('throws when the file is not a .tar.gz', async () => {
        mockedGlobSync.mockReturnValue(['collector/Archive.zip'] as any);

        await expect(handleScript(BASE_ARGV)).rejects.toThrow('Only .tar.gz files are supported');
        expect(getMock).not.toHaveBeenCalled();
    });

    test('accepts an upper-case .TAR.GZ extension', async () => {
        mockedGlobSync.mockReturnValue(['collector/Script.TAR.GZ'] as any);
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue({ status: 200, data: {} });

        await handleScript(BASE_ARGV);

        expect(postMock).toHaveBeenCalledTimes(1);
    });

    // ── Create (POST) ─────────────────────────────────────────────────────────

    test('POSTs a new script when the name does not exist', async () => {
        getMock.mockResolvedValue({ data: [{ id: 'other', name: 'other-script', version: '1.0.0' }] });
        postMock.mockResolvedValue({
            status: 200,
            data: { id: 'new-id', version: '1.0.0', checksum: 'abc', message: 'Fleet script created.' }
        });

        await handleScript({ ...BASE_ARGV, 'script-desc': 'my description' });

        expect(getMock.mock.calls[0][0]).toBe('https://example.instana.com/api/fleet/scripts');
        expect(putMock).not.toHaveBeenCalled();
        expect(postMock).toHaveBeenCalledTimes(1);
        const [url, body, opts] = postMock.mock.calls[0];
        expect(url).toBe('https://example.instana.com/api/fleet/scripts');
        expect(body).toEqual({
            name: 'my-script',
            version: '1.0.0',
            description: 'my description',
            data: FAKE_FILE_BASE64
        });
        expect(opts.headers['Authorization']).toBe('apiToken test-token');
        expect(opts.headers['Content-Type']).toBe('application/json');
        expect(logger.info).toHaveBeenCalledWith(
            'Successfully created script "my-script" (id=new-id, version=1.0.0, checksum=abc): 200'
        );
        expect(logger.info).toHaveBeenCalledWith('Fleet script created.');
    });

    test('omits version and description from the payload when not given', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue({ status: 200, data: { id: 'new-id', version: '1.0.0', checksum: 'abc' } });

        await handleScript({ ...BASE_ARGV, 'script-version': undefined });

        const [, body] = postMock.mock.calls[0];
        expect(body).toEqual({ name: 'my-script', data: FAKE_FILE_BASE64 });
    });

    test('handles a response without a body', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue({ status: 200 });

        await handleScript(BASE_ARGV);

        expect(logger.info).toHaveBeenCalledWith(
            'Successfully created script "my-script" (id=unknown, version=1.0.0, checksum=unknown): 200'
        );
    });

    test('reports an unknown version when neither the request nor the response has one', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue({ status: 200 });

        await handleScript({ ...BASE_ARGV, 'script-version': undefined });

        expect(logger.info).toHaveBeenCalledWith(
            'Successfully created script "my-script" (id=unknown, version=unknown, checksum=unknown): 200'
        );
    });

    test('reads the list from an items wrapper', async () => {
        getMock.mockResolvedValue({ data: { items: [{ id: 'abc', name: 'my-script', version: '1.0.0' }] } });
        putMock.mockResolvedValue({ status: 200, data: {} });

        await handleScript(BASE_ARGV);

        expect(putMock.mock.calls[0][0]).toBe('https://example.instana.com/api/fleet/scripts/abc');
    });

    // ── Update (PUT) ──────────────────────────────────────────────────────────

    test('PUTs to the existing script id when the name exists', async () => {
        getMock.mockResolvedValue({ data: [{ id: 'existing-id', name: 'my-script', version: '1.0.0' }] });
        putMock.mockResolvedValue({
            status: 200,
            data: { id: 'existing-id', version: '1.0.1', checksum: 'def', message: 'Fleet script updated to version 1.0.1.' }
        });

        await handleScript({ ...BASE_ARGV, 'script-version': undefined });

        expect(postMock).not.toHaveBeenCalled();
        expect(putMock).toHaveBeenCalledTimes(1);
        const [url, body] = putMock.mock.calls[0];
        expect(url).toBe('https://example.instana.com/api/fleet/scripts/existing-id');
        expect(body).toEqual({ name: 'my-script', data: FAKE_FILE_BASE64 });
        expect(logger.info).toHaveBeenCalledWith(
            'Successfully updated script "my-script" (id=existing-id, version=1.0.1, checksum=def): 200'
        );
    });

    test('falls back to the existing id when the update response has none', async () => {
        getMock.mockResolvedValue({ data: [{ id: 'existing-id', name: 'my-script', version: '1.0.0' }] });
        putMock.mockResolvedValue({ status: 200 });

        await handleScript(BASE_ARGV);

        expect(logger.info).toHaveBeenCalledWith(
            'Successfully updated script "my-script" (id=existing-id, version=1.0.0, checksum=unknown): 200'
        );
    });

    test('updates the highest version when the name has several', async () => {
        getMock.mockResolvedValue({
            data: [
                { id: 'v9', name: 'my-script', version: '1.9.0' },
                { id: 'v10', name: 'my-script', version: '1.10.0' },
                { id: 'v2', name: 'my-script', version: '1.2.0' },
                { id: 'other', name: 'other-script', version: '9.0.0' }
            ]
        });
        putMock.mockResolvedValue({ status: 200, data: {} });

        await handleScript({ ...BASE_ARGV, 'script-version': undefined });

        expect(putMock.mock.calls[0][0]).toBe('https://example.instana.com/api/fleet/scripts/v10');
    });

    test('updates the exact version when --script-version is specified', async () => {
        getMock.mockResolvedValue({
            data: [
                { id: 'v1', name: 'my-script', version: '1.0.0' },
                { id: 'v2', name: 'my-script', version: '2.0.0' }
            ]
        });
        putMock.mockResolvedValue({ status: 200, data: {} });

        await handleScript({ ...BASE_ARGV, 'script-version': '1.0.0' });

        expect(putMock.mock.calls[0][0]).toBe('https://example.instana.com/api/fleet/scripts/v1');
    });

    test('POSTs when specified --script-version does not exist yet for existing name', async () => {
        getMock.mockResolvedValue({
            data: [
                { id: 'v1', name: 'my-script', version: '1.0.0' }
            ]
        });
        postMock.mockResolvedValue({ status: 200, data: { id: 'new-v2' } });

        await handleScript({ ...BASE_ARGV, 'script-version': '2.0.0' });

        expect(postMock).toHaveBeenCalledTimes(1);
        expect(putMock).not.toHaveBeenCalled();
    });

    test('compares versions with missing or invalid parts', async () => {
        getMock.mockResolvedValue({
            data: [
                { id: 'short', name: 'my-script', version: '1' },
                { id: 'junk', name: 'my-script', version: 'x.y' },
                { id: 'nover', name: 'my-script' },
                { id: 'long', name: 'my-script', version: '1.0.5' }
            ]
        });
        putMock.mockResolvedValue({ status: 200, data: {} });

        await handleScript({ ...BASE_ARGV, 'script-version': undefined });

        expect(putMock.mock.calls[0][0]).toBe('https://example.instana.com/api/fleet/scripts/long');
    });

    // ── Debug logging ─────────────────────────────────────────────────────────

    test('masks the archive data in the debug payload', async () => {
        (logger.isDebugEnabled as jest.Mock).mockReturnValue(true);
        getMock.mockResolvedValue({ data: [] });
        postMock.mockResolvedValue({ status: 200, data: { id: 'new-id' } });

        await handleScript(BASE_ARGV);

        const debugCalls = (logger.debug as jest.Mock).mock.calls.map(c => c[0]).join('\n');
        expect(debugCalls).toContain('<base64>');
        expect(debugCalls).not.toContain(FAKE_FILE_BASE64);
    });

    // ── Errors ────────────────────────────────────────────────────────────────

    test('rethrows when listing existing scripts fails', async () => {
        const error = new Error('list failed');
        getMock.mockRejectedValue(error);

        await expect(handleScript(BASE_ARGV)).rejects.toThrow('list failed');
        expect(postMock).not.toHaveBeenCalled();
        expect(logger.error).toHaveBeenCalledWith('Failed fetch existing scripts: Error: list failed');
    });

    test('rethrows when creating fails', async () => {
        getMock.mockResolvedValue({ data: [] });
        postMock.mockRejectedValue(new Error('create failed'));

        await expect(handleScript(BASE_ARGV)).rejects.toThrow('create failed');
        expect(logger.error).toHaveBeenCalledWith('Failed create script "my-script": Error: create failed');
    });

    test('rethrows when updating fails', async () => {
        getMock.mockResolvedValue({ data: [{ id: 'existing-id', name: 'my-script', version: '1.0.0' }] });
        putMock.mockRejectedValue(new Error('update failed'));

        await expect(handleScript(BASE_ARGV)).rejects.toThrow('update failed');
        expect(logger.error).toHaveBeenCalledWith('Failed update script "my-script": Error: update failed');
    });
});
