// Copyright (c) 2025-2026 Digital Asset (Switzerland) GmbH and/or its affiliates. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { fromBase64, hexToBytes, toBase64, toHex } from './bytes.ts'
import { TxHashingError } from './errors.ts'
import { computeTopologyMultiHash } from './topology.ts'

/**
 * EIP-712 typed data, as `eth_signTypedData_v4` takes it.
 *
 * `signMessage` uses EIP-712's type system to describe Canton operations, but not EIP-712's
 * signature: each operation (`primaryType`) is signed under its own Canton rule.
 */
export interface Eip712TypedData {
    types: Record<string, { name: string; type: string }[]>
    primaryType: string
    domain: Record<string, unknown>
    message: Record<string, unknown>
}

/** The `primaryType` of one or more topology transactions signed together */
export const CANTON_TOPOLOGY_TRANSACTIONS = 'CantonTopologyTransactions'

/** The EIP-712 domain of Canton operations (draft) */
export const CANTON_EIP712_DOMAIN = { name: 'Canton', version: '1' } as const

/** The standard `types` of `CantonTopologyTransactions` (draft) */
export const CANTON_TOPOLOGY_TRANSACTIONS_TYPES: Readonly<
    Eip712TypedData['types']
> = {
    EIP712Domain: [
        { name: 'name', type: 'string' },
        { name: 'version', type: 'string' },
    ],
    [CANTON_TOPOLOGY_TRANSACTIONS]: [{ name: 'transactions', type: 'bytes[]' }],
}

/**
 * Builds the `CantonTopologyTransactions` typed data for a set of topology transactions.
 *
 * @param topologyTxs - The topology transactions, in base64 format as the Ledger API returns them or as bytes
 */
export function cantonTopologyTransactionsTypedData(
    topologyTxs: string[] | Uint8Array[]
): Eip712TypedData {
    return {
        types: structuredClone(
            CANTON_TOPOLOGY_TRANSACTIONS_TYPES
        ) as Eip712TypedData['types'],
        primaryType: CANTON_TOPOLOGY_TRANSACTIONS,
        domain: { ...CANTON_EIP712_DOMAIN },
        message: {
            transactions: topologyTxs.map(
                (topologyTx) =>
                    `0x${toHex(typeof topologyTx === 'string' ? fromBase64(topologyTx) : topologyTx)}`
            ),
        },
    }
}

function invalid(message: string, path?: string): TxHashingError {
    return new TxHashingError('INVALID_VALUE', message, path)
}

function sameJson(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Checks that typed data is a `CantonTopologyTransactions` operation with the standard types and domain,
 * and returns its topology transactions.
 *
 * @returns The topology transactions, in base64 format as the Ledger API takes them
 * @throws TxHashingError if the typed data is not a well-formed `CantonTopologyTransactions`
 */
export function topologyTransactionsFromTypedData(
    typedData: Eip712TypedData
): string[] {
    if (typedData.primaryType !== CANTON_TOPOLOGY_TRANSACTIONS) {
        throw invalid(
            `primaryType is not ${CANTON_TOPOLOGY_TRANSACTIONS}`,
            'primaryType'
        )
    }
    if (!sameJson(typedData.types, CANTON_TOPOLOGY_TRANSACTIONS_TYPES)) {
        throw invalid(
            `types are not the standard types of ${CANTON_TOPOLOGY_TRANSACTIONS}`,
            'types'
        )
    }
    if (!sameJson(typedData.domain, CANTON_EIP712_DOMAIN)) {
        throw invalid('domain is not the Canton domain', 'domain')
    }
    const { message } = typedData
    const keys = Object.keys(message ?? {})
    if (keys.length !== 1 || keys[0] !== 'transactions') {
        throw invalid('message must have only a transactions field', 'message')
    }
    const transactions = message.transactions
    if (!Array.isArray(transactions) || transactions.length === 0) {
        throw invalid(
            'transactions must be a non-empty list',
            'message.transactions'
        )
    }
    return transactions.map((transaction: unknown, i) => {
        const path = `message.transactions[${i}]`
        if (
            typeof transaction !== 'string' ||
            !transaction.startsWith('0x') ||
            transaction.length <= 2
        ) {
            throw invalid(
                'a transaction must be non-empty 0x-prefixed hex',
                path
            )
        }
        return toBase64(hexToBytes(transaction.slice(2).toLowerCase(), path))
    })
}

/**
 * Computes the hash an `eip712` operation is signed over, under that operation's own Canton signing rule.
 * EIP-712's own digest is never computed: Canton does not verify signatures over it.
 *
 * @returns The hash in base64 format
 * @throws TxHashingError if the operation is unknown or malformed
 */
export async function hashCantonTypedData(
    typedData: Eip712TypedData
): Promise<string> {
    switch (typedData.primaryType) {
        case CANTON_TOPOLOGY_TRANSACTIONS:
            return computeTopologyMultiHash(
                topologyTransactionsFromTypedData(typedData)
            )
        default:
            throw invalid(
                `Unsupported primaryType: ${typedData.primaryType}`,
                'primaryType'
            )
    }
}
