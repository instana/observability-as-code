import axios from 'axios';
import { handleApply } from '../../handlers/apply-config';

jest.mock('axios');
jest.mock('../../logger', () => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    level: 'info',
    isDebugEnabled: jest.fn(() => false)
}));

const mockedAxios = axios as jest.Mocked<typeof axios>;

const AGENT = 'com.ibm.instana.agent';
const OTEL = 'com.ibm.opentelemetrycollector';
const EXT = 'com.ibm.instana.customcollector';

const baseArgv = {
    server: 'example.instana.com',
    token: 'test-token',
    type: AGENT,
    tag: ['env=prod'],
    'config-name': 'alpha',
    'config-version': '1.9.0',
    debug: false
};

const listed = [
    { configuration_id: 'a-1', name: 'alpha', version: '1.9.0' },
    { configuration_id: 'a-2', name: 'alpha', version: '1.10.0' },
    { configuration_id: 'b-1', name: 'beta', version: '1.0.0' }
];

describe('handleApply', () => {
    let getMock: jest.Mock;
    let postMock: jest.Mock;
    let assignments: any[];

    const sentActions = () => postMock.mock.calls.map((c: any[]) => c[1].action);

    beforeEach(() => {
        jest.clearAllMocks();
        delete process.env.INSTANA_SERVER;
        delete process.env.INSTANA_API_TOKEN;
        assignments = [];
        getMock = jest.fn().mockImplementation(async (url: string) => ({
            data: url.endsWith('/configuration-assignments') ? assignments : listed
        }));
        postMock = jest.fn().mockResolvedValue({ data: { requestId: 'r-1', status: 'accepted' } });
        mockedAxios.create.mockReturnValue({ get: getMock, post: postMock } as any);
        mockedAxios.isAxiosError.mockReturnValue(false);
    });

    describe('Instana agent', () => {
        test('updates the configuration with the resolved ID, then restarts the agent', async () => {
            await handleApply(baseArgv);

            expect(sentActions()).toEqual(['agent.configuration.update', 'agent.restart']);
            const update = postMock.mock.calls[0][1];
            expect(update.type).toBe(AGENT);
            expect(update.tags).toEqual({ env: 'prod' });
            expect(update.args).toEqual({ configurationId: 'a-1' });
            expect(postMock.mock.calls[1][1].tags).toEqual({ env: 'prod' });
            expect(postMock.mock.calls[1][1].args).toBeUndefined();
        });

        test('resolves the exact version, not a similar one', async () => {
            await handleApply({ ...baseArgv, 'config-version': '1.10.0' });

            expect(postMock.mock.calls[0][1].args).toEqual({ configurationId: 'a-2' });
        });

        test('does not query assignments', async () => {
            await handleApply(baseArgv);

            expect(getMock).toHaveBeenCalledTimes(1);
        });

        test('does not restart when the update request fails', async () => {
            postMock.mockRejectedValueOnce(new Error('update failed'));

            await expect(handleApply(baseArgv)).rejects.toThrow('update failed');
            expect(sentActions()).toEqual(['agent.configuration.update']);
        });
    });

    describe('OpenTelemetry collector', () => {
        test('only updates the configuration', async () => {
            await handleApply({ ...baseArgv, type: OTEL });

            expect(sentActions()).toEqual(['agent.configuration.update']);
            expect(postMock.mock.calls[0][1].type).toBe(OTEL);
        });
    });

    describe('extension (custom collector)', () => {
        const extArgv = { ...baseArgv, type: EXT, tag: ['hostname=host1.example.com'] };

        test('deploys when the host has no assignment for this configuration', async () => {
            await handleApply(extArgv);

            expect(sentActions()).toEqual(['agent.component.deploy']);
            expect(postMock.mock.calls[0][1].args).toEqual({ configurationId: 'a-1' });
        });

        test('updates when the host has an assignment for the same version', async () => {
            assignments = [{ configuration_id: 'a-1', agent_host: 'host1.example.com' }];

            await handleApply(extArgv);

            expect(sentActions()).toEqual(['agent.configuration.update']);
        });

        test('updates when the host has an assignment for another version of the same name', async () => {
            assignments = [{ configuration_id: 'a-2', agent_host: 'host1.example.com' }];

            await handleApply(extArgv);

            expect(sentActions()).toEqual(['agent.configuration.update']);
        });

        test('compares the host name ignoring case', async () => {
            assignments = [{ configuration_id: 'a-1', agent_host: 'HOST1.example.com' }];

            await handleApply(extArgv);

            expect(sentActions()).toEqual(['agent.configuration.update']);
        });

        test('deploys when only another host has an assignment', async () => {
            assignments = [{ configuration_id: 'a-1', agent_host: 'other.example.com' }];

            await handleApply(extArgv);

            expect(sentActions()).toEqual(['agent.component.deploy']);
        });

        test('deploys when the host only has an assignment for a configuration of another name', async () => {
            assignments = [{ configuration_id: 'b-1', agent_host: 'host1.example.com' }];

            await handleApply(extArgv);

            expect(sentActions()).toEqual(['agent.component.deploy']);
        });

        test('asks for the assignments of the same type', async () => {
            await handleApply(extArgv);

            const call = getMock.mock.calls.find((c: any[]) => c[0].endsWith('/configuration-assignments'));
            expect(call[1].params).toEqual({ type: EXT });
        });

        test('fails before any request when there is no hostname tag', async () => {
            await expect(handleApply({ ...extArgv, tag: ['env=prod'] })).rejects.toThrow('needs --tag hostname=<fqdn>');

            expect(getMock).not.toHaveBeenCalled();
            expect(postMock).not.toHaveBeenCalled();
        });
    });

    describe('lookup and validation', () => {
        test('fails with the available versions when the version does not exist', async () => {
            await expect(handleApply({ ...baseArgv, 'config-version': '9.9.9' })).rejects.toThrow(
                'Configuration "alpha" has no version 9.9.9. Available: 1.9.0, 1.10.0'
            );
            expect(postMock).not.toHaveBeenCalled();
        });

        test('fails with the existing names when the name does not exist', async () => {
            await expect(handleApply({ ...baseArgv, 'config-name': 'gamma' })).rejects.toThrow(
                'Configuration "gamma" not found. Existing names: alpha, beta'
            );
            expect(postMock).not.toHaveBeenCalled();
        });

        test('fails for an unsupported type', async () => {
            await expect(handleApply({ ...baseArgv, type: 'com.example.other' })).rejects.toThrow('Unsupported type');
            expect(getMock).not.toHaveBeenCalled();
        });

        test('fails when the type is missing', async () => {
            await expect(handleApply({ ...baseArgv, type: undefined })).rejects.toThrow('--type');
        });

        test('fails when a tag is not key=value', async () => {
            await expect(handleApply({ ...baseArgv, tag: ['broken'] })).rejects.toThrow('Invalid tag format');
            expect(getMock).not.toHaveBeenCalled();
        });

        test('fails when the server is missing', async () => {
            await expect(handleApply({ ...baseArgv, server: undefined })).rejects.toThrow('Missing server');
        });
    });
});
