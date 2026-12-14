// Copyright (c) 2025-2026 Digital Asset (Switzerland) GmbH and/or its affiliates. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { rpcErrors } from '@canton-network/core-rpc-errors'
import { cantonTopologyTransactionsTypedData } from '@canton-network/core-tx-hashing'
import type { JsonRpcResponse } from '@canton-network/core-types'
import type { Request, Response } from 'express'
import { pino } from 'pino'
import { sink } from 'pino-test'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { jsonRpcHandler } from '../middleware/jsonRpcHandler.ts'
import { paramSchemas } from './rpc-gen/schemas.ts'
import type {
    SignMessageParams,
    SignMessageResult,
    TypedData,
} from './rpc-gen/typings.ts'

const topologyTypedData = cantonTopologyTransactionsTypedData([
    'CgMyLjE=',
    'CgMyLjI=',
]) as TypedData

// signMessage's params as the Wallet Gateway receives them over JSON-RPC:
// validated against the generated schema of the dApp API, then handed to the controller.
describe('signMessage over JSON-RPC', () => {
    const logger = pino({ level: 'silent' }, sink())
    const signMessage = vi.fn(
        async (_params: SignMessageParams): Promise<SignMessageResult> => ({
            messageId: 'message-id',
            userUrl: 'https://user.api.example/sign-message/index.html',
        })
    )

    beforeEach(() => {
        signMessage.mockClear()
    })

    async function call(params: unknown): Promise<JsonRpcResponse> {
        const res = { status: vi.fn(), json: vi.fn() }
        res.status.mockReturnValue(res)
        jsonRpcHandler<{ signMessage: typeof signMessage }>({
            controller: { signMessage },
            logger,
            paramSchemas: { signMessage: paramSchemas.signMessage! },
        })(
            {
                method: 'POST',
                body: { jsonrpc: '2.0', id: 1, method: 'signMessage', params },
            } as Request,
            res as unknown as Response,
            vi.fn()
        )
        await vi.waitUntil(() => res.json.mock.calls.length > 0)
        return res.json.mock.calls[0]![0] as JsonRpcResponse
    }

    it.each<[string, SignMessageParams]>([
        ['a text message', { message: 'hello' }],
        [
            'a prepared transaction',
            {
                message: 'cHJlcGFyZWQ=',
                signingPayloadKind: 'canton-prepared-transaction',
            },
        ],
        [
            'a prepared transaction with its hashing scheme',
            {
                message: 'cHJlcGFyZWQ=',
                signingPayloadKind: 'canton-prepared-transaction',
                hashingSchemeVersion: 'HASHING_SCHEME_VERSION_V3',
            },
        ],
        [
            'CantonTopologyTransactions typed data',
            { message: topologyTypedData, signingPayloadKind: 'eip712' },
        ],
        [
            'typed data with values the types do not name',
            {
                message: {
                    ...topologyTypedData,
                    domain: { name: 'Canton', version: '1', chainId: 1 },
                    message: { transactions: ['0x00'], note: { a: [1] } },
                },
                signingPayloadKind: 'eip712',
            },
        ],
    ])('passes %s to the controller unchanged', async (_, params) => {
        const response = await call(params)

        expect(response).toMatchObject({ result: { messageId: 'message-id' } })
        expect(signMessage).toHaveBeenCalledWith(params)
    })

    it.each<[string, unknown]>([
        [
            'an unknown signingPayloadKind',
            { message: 'hello', signingPayloadKind: 'canton-unknown' },
        ],
        [
            'an unknown hashingSchemeVersion',
            {
                message: 'cHJlcGFyZWQ=',
                signingPayloadKind: 'canton-prepared-transaction',
                hashingSchemeVersion: 'HASHING_SCHEME_VERSION_V1',
            },
        ],
        ['a message that is neither text nor typed data', { message: 42 }],
        ['an unknown property', { message: 'hello', messageType: 'text' }],
        [
            'typed data without a primaryType',
            {
                message: { ...topologyTypedData, primaryType: undefined },
                signingPayloadKind: 'eip712',
            },
        ],
        [
            'typed data whose type has a field without a type',
            {
                message: {
                    ...topologyTypedData,
                    types: { CantonTopologyTransactions: [{ name: 'x' }] },
                },
                signingPayloadKind: 'eip712',
            },
        ],
        [
            'typed data with an unknown property',
            {
                message: { ...topologyTypedData, salt: '0x00' },
                signingPayloadKind: 'eip712',
            },
        ],
    ])(
        'rejects %s with invalidParams before the controller',
        async (_, params) => {
            const response = await call(params)

            expect(response).toMatchObject({
                error: { code: rpcErrors.invalidParams().code },
            })
            expect(signMessage).not.toHaveBeenCalled()
        }
    )
})
