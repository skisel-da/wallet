// Copyright (c) 2025-2026 Digital Asset (Switzerland) GmbH and/or its affiliates. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest'

import {
    CANTON_TOPOLOGY_TRANSACTIONS,
    cantonTopologyTransactionsTypedData,
    type Eip712TypedData,
    hashCantonTypedData,
    topologyTransactionsFromTypedData,
} from '../eip712.ts'
import { TxHashingError } from '../errors.ts'
import decentralizedParty from './fixtures/topology-decentralized-party.json'

const { topologyTransactions, multiHash } = decentralizedParty.v30

describe('cantonTopologyTransactionsTypedData', () => {
    it('builds the standard typed data, with the transactions as 0x hex', () => {
        const typedData =
            cantonTopologyTransactionsTypedData(topologyTransactions)

        expect(typedData.primaryType).toBe(CANTON_TOPOLOGY_TRANSACTIONS)
        expect(typedData.domain).toEqual({ name: 'Canton', version: '1' })
        expect(typedData.types).toEqual({
            EIP712Domain: [
                { name: 'name', type: 'string' },
                { name: 'version', type: 'string' },
            ],
            CantonTopologyTransactions: [
                { name: 'transactions', type: 'bytes[]' },
            ],
        })
        const transactions = typedData.message.transactions as string[]
        expect(transactions).toHaveLength(topologyTransactions.length)
        expect(transactions[0]).toMatch(/^0x[0-9a-f]+$/)
    })
})

describe('topologyTransactionsFromTypedData', () => {
    const typedData = () =>
        cantonTopologyTransactionsTypedData(topologyTransactions)

    it('returns the transactions as base64', () => {
        expect(topologyTransactionsFromTypedData(typedData())).toEqual(
            topologyTransactions
        )
    })

    it('accepts upper-case hex', () => {
        const data = typedData()
        data.message.transactions = (data.message.transactions as string[]).map(
            (tx) => `0x${tx.slice(2).toUpperCase()}`
        )

        expect(topologyTransactionsFromTypedData(data)).toEqual(
            topologyTransactions
        )
    })

    it.each<[string, (data: Eip712TypedData) => void]>([
        ['another primaryType', (data) => (data.primaryType = 'Mail')],
        [
            'extra types',
            (data) => (data.types.Extra = [{ name: 'x', type: 'string' }]),
        ],
        [
            'a changed field type',
            (data) =>
                (data.types.CantonTopologyTransactions = [
                    { name: 'transactions', type: 'bytes' },
                ]),
        ],
        ['another domain', (data) => (data.domain = { name: 'Ethereum' })],
        ['an extra message field', (data) => (data.message.note = 'hi')],
        ['no transactions', (data) => (data.message.transactions = [])],
        [
            'a transaction without 0x',
            (data) => (data.message.transactions = ['0a2c']),
        ],
        [
            'a transaction that is not hex',
            (data) => (data.message.transactions = ['0xzz']),
        ],
    ])('refuses %s', (_, mutate) => {
        const data = typedData()
        mutate(data)

        expect(() => topologyTransactionsFromTypedData(data)).toThrow(
            TxHashingError
        )
    })
})

describe('hashCantonTypedData', () => {
    it('signs CantonTopologyTransactions over the Canton multi-hash, not the EIP-712 digest', async () => {
        expect(
            await hashCantonTypedData(
                cantonTopologyTransactionsTypedData(topologyTransactions)
            )
        ).toBe(multiHash)
    })

    it('refuses an unknown primaryType', async () => {
        await expect(
            hashCantonTypedData({
                types: {},
                primaryType: 'Mail',
                domain: {},
                message: {},
            })
        ).rejects.toThrow(/Unsupported primaryType/)
    })
})
