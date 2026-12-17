import axios from 'axios';
import { handleDelete } from '../../handlers/delete';

jest.mock('axios');
jest.mock('../../logger', () => ({
    info: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    level: 'info',
    isDebugEnabled: jest.fn(() => false)
}));

const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('handleDelete', () => {
    const baseArgv = {
        server: 'localhost:8080',
        token: 'test-token',
        'configuration-id': '0YRwTeVfT5eIkBCCLBUPHQ',
        debug: false
    };

    const deleteResponse = {
        id: '0YRwTeVfT5eIkBCCLBUPHQ',
        configuration_version: null,
        status: 'deleting',
        message: 'Fleet configuration deleted.',
        configuration: null
    };

    beforeEach(() => {
        jest.clearAllMocks();
        process.env.INSTANA_SERVER = 'localhost:8080';
        process.env.INSTANA_API_TOKEN = 'test-token';

        const logger = require('../../logger');
        logger.isDebugEnabled.mockReturnValue(false);

        mockedAxios.create.mockReturnValue({
            delete: jest.fn()
        } as any);
    });

    test('successfully deletes a configuration by ID', async () => {
        const deleteMock = jest.fn().mockResolvedValue({ status: 200, data: deleteResponse });
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);

        const result = await handleDelete(baseArgv);

        expect(deleteMock).toHaveBeenCalledTimes(1);
        const [url, config] = deleteMock.mock.calls[0];
        expect(url).toBe('https://localhost:8080/api/fleet/configurations/0YRwTeVfT5eIkBCCLBUPHQ');
        expect(config.headers['Authorization']).toBe('apiToken test-token');
        expect(result).toEqual(deleteResponse);
    });

    test('uses environment variables when server/token not in argv', async () => {
        const deleteMock = jest.fn().mockResolvedValue({ status: 200, data: deleteResponse });
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);

        const result = await handleDelete({ 'configuration-id': '0YRwTeVfT5eIkBCCLBUPHQ' });

        expect(result).toEqual(deleteResponse);
        expect(deleteMock).toHaveBeenCalledTimes(1);
    });

    test('throws when server is missing from argv and env', async () => {
        delete process.env.INSTANA_SERVER;

        const argv = { token: 'test-token', 'configuration-id': 'abc' };
        await expect(handleDelete(argv)).rejects.toThrow(
            'Missing server. Specify --server or set INSTANA_SERVER'
        );
    });

    test('throws when token is missing from argv and env', async () => {
        delete process.env.INSTANA_API_TOKEN;

        const argv = { server: 'localhost:8080', 'configuration-id': 'abc' };
        await expect(handleDelete(argv)).rejects.toThrow(
            'Missing API token. Specify --token or set INSTANA_API_TOKEN'
        );
    });

    test('throws when configuration-id is missing', async () => {
        const deleteMock = jest.fn();
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);

        await expect(
            handleDelete({ ...baseArgv, 'configuration-id': undefined })
        ).rejects.toThrow('Missing required parameter: --configuration-id, or --config-name to delete by name');
        expect(deleteMock).not.toHaveBeenCalled();
    });

    test('sets debug log level when debug flag is true', async () => {
        const deleteMock = jest.fn().mockResolvedValue({ status: 200, data: deleteResponse });
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);
        const logger = require('../../logger');

        await handleDelete({ ...baseArgv, debug: true });

        expect(logger.level).toBe('debug');
    });

    test('logs status and message at info level', async () => {
        const deleteMock = jest.fn().mockResolvedValue({ status: 200, data: deleteResponse });
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);
        const logger = require('../../logger');

        await handleDelete(baseArgv);

        expect(logger.info).toHaveBeenCalledWith('Status: deleting...');
        expect(logger.info).toHaveBeenCalledWith('Message: Fleet configuration deleted.');
    });

    test('handles an undefined response body', async () => {
        const deleteMock = jest.fn().mockResolvedValue({ status: 204, data: undefined });
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);
        const logger = require('../../logger');
        logger.isDebugEnabled.mockReturnValue(true);

        const result = await handleDelete(baseArgv);

        expect(result).toBeUndefined();
        expect(logger.info).toHaveBeenCalledTimes(2);
        expect(logger.debug).not.toHaveBeenCalled();
    });

    test('does not log status or message when the response body has neither', async () => {
        const deleteMock = jest.fn().mockResolvedValue({ status: 200, data: { id: 'abc' } });
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);
        const logger = require('../../logger');

        await handleDelete(baseArgv);

        expect(logger.info).toHaveBeenCalledTimes(2);
        expect(logger.info).not.toHaveBeenCalledWith(expect.stringMatching(/^(Status|Message):/));
    });

    test('logs the full response body only in debug mode', async () => {
        const deleteMock = jest.fn().mockResolvedValue({ status: 200, data: deleteResponse });
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);
        const logger = require('../../logger');
        logger.isDebugEnabled.mockReturnValue(true);

        await handleDelete(baseArgv);

        expect(logger.debug).toHaveBeenCalledWith(JSON.stringify(deleteResponse, null, 2));
        expect(logger.info).not.toHaveBeenCalledWith(JSON.stringify(deleteResponse, null, 2));
    });

    test('does not log the full response body when debug is disabled', async () => {
        const deleteMock = jest.fn().mockResolvedValue({ status: 200, data: deleteResponse });
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);
        const logger = require('../../logger');

        await handleDelete(baseArgv);

        expect(logger.info).not.toHaveBeenCalledWith(JSON.stringify(deleteResponse, null, 2));
        expect(logger.debug).not.toHaveBeenCalled();
    });

    test('does not log status, message or body when the response is empty', async () => {
        const deleteMock = jest.fn().mockResolvedValue({ status: 204, data: '' });
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);
        const logger = require('../../logger');
        logger.isDebugEnabled.mockReturnValue(true);

        const result = await handleDelete(baseArgv);

        expect(result).toBe('');
        expect(logger.info).toHaveBeenCalledTimes(2);
        expect(logger.debug).not.toHaveBeenCalled();
    });

    test('logs error and rethrows on HTTP error response', async () => {
        const axiosError = Object.assign(new Error('Not Found'), {
            isAxiosError: true,
            response: { data: { errors: ['Fleet configuration with ID abc not found'] } }
        });
        const deleteMock = jest.fn().mockRejectedValue(axiosError);
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);
        mockedAxios.isAxiosError.mockReturnValue(true);
        const logger = require('../../logger');

        await expect(handleDelete(baseArgv)).rejects.toThrow('Not Found');
        expect(logger.error).toHaveBeenCalledWith(
            expect.stringContaining('Failed to delete configuration (id=0YRwTeVfT5eIkBCCLBUPHQ)')
        );
    });

    test('logs error and rethrows on network error', async () => {
        const networkError = Object.assign(new Error('Network Error'), {
            isAxiosError: true,
            response: undefined
        });
        const deleteMock = jest.fn().mockRejectedValue(networkError);
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);
        mockedAxios.isAxiosError.mockReturnValue(true);

        await expect(handleDelete(baseArgv)).rejects.toThrow('Network Error');
    });

    test('logs error and rethrows on non-axios error', async () => {
        const plainError = new Error('Something unexpected');
        const deleteMock = jest.fn().mockRejectedValue(plainError);
        mockedAxios.create.mockReturnValue({ delete: deleteMock } as any);
        mockedAxios.isAxiosError.mockReturnValue(false);

        await expect(handleDelete(baseArgv)).rejects.toThrow('Something unexpected');
    });
    describe('delete by name', () => {
        const TYPE = 'com.ibm.instana.agent';
        const nameArgv = { server: 'localhost:8080', token: 'test-token', type: TYPE, 'config-name': 'alpha', debug: false };
        const listed = [
            { configuration_id: 'a-1', name: 'alpha', version: '1.9.0' },
            { configuration_id: 'a-2', name: 'alpha', version: '1.10.0' },
            { configuration_id: 'a-3', name: 'alpha', version: '1.2.0' },
            { configuration_id: 'b-1', name: 'beta', version: '1.0.0' }
        ];
        let getMock: jest.Mock;
        let deleteMock: jest.Mock;

        beforeEach(() => {
            getMock = jest.fn().mockResolvedValue({ data: listed });
            deleteMock = jest.fn().mockResolvedValue({ status: 200, data: { status: 'deleting' } });
            mockedAxios.create.mockReturnValue({ get: getMock, delete: deleteMock } as any);
            mockedAxios.isAxiosError.mockReturnValue(false);
        });

        const deletedUrls = () => deleteMock.mock.calls.map((c: any[]) => c[0]);

        test('deletes exactly the requested version', async () => {
            await handleDelete({ ...nameArgv, 'config-version': '1.10.0' });

            expect(getMock).toHaveBeenCalledWith('https://localhost:8080/api/fleet/configurations', {
                params: { type: TYPE },
                headers: { 'Authorization': 'apiToken test-token' }
            });
            expect(deletedUrls()).toEqual(['https://localhost:8080/api/fleet/configurations/a-2']);
        });

        test('does not need --yes for a single version', async () => {
            await handleDelete({ ...nameArgv, 'config-version': '1.9.0', yes: false });

            expect(deleteMock).toHaveBeenCalledTimes(1);
        });

        test('fails with the available versions when the version does not exist', async () => {
            await expect(handleDelete({ ...nameArgv, 'config-version': '9.9.9' })).rejects.toThrow(
                'Configuration "alpha" has no version 9.9.9. Available: 1.9.0, 1.10.0, 1.2.0'
            );
            expect(deleteMock).not.toHaveBeenCalled();
        });

        test('fails with the existing names when the name does not exist', async () => {
            await expect(handleDelete({ ...nameArgv, 'config-name': 'gamma', 'config-version': '1.0.0' })).rejects.toThrow(
                'Configuration "gamma" not found. Existing names: alpha, beta'
            );
            expect(deleteMock).not.toHaveBeenCalled();
        });

        test('fails for an unknown name when deleting all versions', async () => {
            await expect(handleDelete({ ...nameArgv, 'config-name': 'gamma', yes: true })).rejects.toThrow(
                'Configuration "gamma" not found'
            );
            expect(deleteMock).not.toHaveBeenCalled();
        });

        test('refuses to delete all versions without --yes and names them', async () => {
            await expect(handleDelete(nameArgv)).rejects.toThrow(
                'This deletes all 3 version(s) of "alpha" (1.9.0, 1.10.0, 1.2.0). Use --yes to confirm'
            );
            expect(deleteMock).not.toHaveBeenCalled();
        });

        test('deletes every version of the name with --yes and nothing else', async () => {
            const result = await handleDelete({ ...nameArgv, yes: true });

            expect(deletedUrls()).toEqual([
                'https://localhost:8080/api/fleet/configurations/a-1',
                'https://localhost:8080/api/fleet/configurations/a-2',
                'https://localhost:8080/api/fleet/configurations/a-3'
            ]);
            expect(result).toHaveLength(3);
            const logger = require('../../logger');
            expect(logger.info).toHaveBeenCalledWith('Deleted all 3 version(s) of "alpha"');
        });

        test('keeps going when one version fails, then reports the failure', async () => {
            const conflict = Object.assign(new Error('Conflict'), {
                isAxiosError: true,
                response: { data: { errors: ['assignment still references it'] } }
            });
            mockedAxios.isAxiosError.mockReturnValue(true);
            deleteMock
                .mockResolvedValueOnce({ status: 200, data: {} })
                .mockRejectedValueOnce(conflict)
                .mockResolvedValueOnce({ status: 200, data: {} });
            const logger = require('../../logger');

            await expect(handleDelete({ ...nameArgv, yes: true })).rejects.toThrow(
                '1 of 3 version(s) of "alpha" could not be deleted'
            );

            expect(deleteMock).toHaveBeenCalledTimes(3);
            expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Failed to delete configuration (id=a-2)'));
            expect(logger.error).toHaveBeenCalledWith('Could not delete "alpha" version 1.10.0 (id=a-2), continuing');
        });

        test('shows the backend error when a single version is blocked by an assignment', async () => {
            const conflict = Object.assign(new Error('Conflict'), {
                isAxiosError: true,
                response: { data: { errors: ['assignment still references it'] } }
            });
            mockedAxios.isAxiosError.mockReturnValue(true);
            deleteMock.mockRejectedValue(conflict);
            const logger = require('../../logger');

            await expect(handleDelete({ ...nameArgv, 'config-version': '1.9.0' })).rejects.toThrow('Conflict');
            expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('assignment still references it'));
        });

        test('requires --type with --config-name', async () => {
            await expect(handleDelete({ ...nameArgv, type: undefined })).rejects.toThrow(
                'Missing required parameter: --type'
            );
            expect(getMock).not.toHaveBeenCalled();
        });

        test('does not look up configurations when --configuration-id is given', async () => {
            await handleDelete(baseArgv);

            expect(getMock).not.toHaveBeenCalled();
        });

        test('fails when the configuration list request fails', async () => {
            getMock.mockRejectedValue(new Error('Unauthorized'));

            await expect(handleDelete({ ...nameArgv, 'config-version': '1.9.0' })).rejects.toThrow('Unauthorized');
            expect(deleteMock).not.toHaveBeenCalled();
        });
    });
});
