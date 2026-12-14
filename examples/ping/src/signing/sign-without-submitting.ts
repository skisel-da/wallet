// Copyright (c) 2025-2026 Digital Asset (Switzerland) GmbH and/or its affiliates. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

// Asks the wallet to sign Canton data with signMessage's signingPayloadKind,
// without submitting anything, and checks the signature the way a dApp must:
// over the hash the dApp computes itself, with the key of the party it expects.

import {
    cantonTopologyTransactionsTypedData,
    hashCantonTypedData,
    hashPreparedTransaction,
} from '@canton-network/core-tx-hashing'
import * as sdk from '@canton-network/dapp-sdk'

import { createPingCommand } from '../commands/createPingCommand.ts'

export interface SignedWithoutSubmitting {
    signingPayloadKind: string
    /** The hash the dApp computed, base64 */
    hash: string
    /** The hash the participant computed for the same payload, base64 */
    participantHash: string
    signature: string
    /** Whether both hashes match and the signature verifies against the party's key */
    verified: boolean
}

const fromBase64 = (base64: string): Uint8Array<ArrayBuffer> =>
    Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))

const toBase64 = (bytes: Uint8Array): string =>
    btoa(String.fromCharCode(...bytes))

/** Verifies an Ed25519 signature over a hash, all base64 */
async function verifySignature(
    hash: string,
    signature: string,
    publicKey: string
): Promise<boolean> {
    const key = await crypto.subtle.importKey(
        'raw',
        fromBase64(publicKey),
        { name: 'Ed25519' },
        false,
        ['verify']
    )
    return crypto.subtle.verify(
        { name: 'Ed25519' },
        key,
        fromBase64(signature),
        fromBase64(hash)
    )
}

async function connectedSynchronizerId(party: string): Promise<string> {
    const { connectedSynchronizers } = await sdk.ledgerApi({
        requestMethod: 'get',
        resource: '/v2/state/connected-synchronizers',
        query: { party },
    })
    const synchronizerId = connectedSynchronizers?.[0]?.synchronizerId
    if (!synchronizerId) {
        throw new Error(`${party} is not hosted on a connected synchronizer`)
    }
    return synchronizerId
}

async function result(
    signingPayloadKind: string,
    hash: string,
    participantHash: string,
    signature: string,
    publicKey: string
): Promise<SignedWithoutSubmitting> {
    return {
        signingPayloadKind,
        hash,
        participantHash,
        signature,
        verified:
            hash === participantHash &&
            (await verifySignature(hash, signature, publicKey)),
    }
}

/**
 * Prepares a Ping for the party, and has the wallet sign it as one of its
 * signatories would co-sign it: the transaction is not executed.
 */
export async function signPreparedPing(
    wallet: sdk.dappAPI.Wallet
): Promise<SignedWithoutSubmitting> {
    const party = wallet.partyId
    const prepared = await sdk.ledgerApi({
        requestMethod: 'post',
        resource: '/v2/interactive-submission/prepare',
        body: {
            ...createPingCommand(party),
            commandId: `sign-without-submitting-${Date.now()}`,
            actAs: [party],
            readAs: [],
            disclosedContracts: [],
            synchronizerId: await connectedSynchronizerId(party),
            packageIdSelectionPreference: [],
            verboseHashing: false,
        },
    })
    const { preparedTransaction, preparedTransactionHash } = prepared
    const hashingSchemeVersion = prepared.hashingSchemeVersion as
        | 'HASHING_SCHEME_VERSION_V2'
        | 'HASHING_SCHEME_VERSION_V3'
        | 'HASHING_SCHEME_VERSION_V4'
    if (!preparedTransaction) {
        throw new Error('The participant prepared no transaction')
    }

    const { signature } = await sdk.dappSDK.signMessage({
        message: preparedTransaction,
        signingPayloadKind: 'canton-prepared-transaction',
        hashingSchemeVersion,
    })

    const hash = (
        await hashPreparedTransaction(preparedTransaction, {
            hashingScheme: hashingSchemeVersion,
        })
    ).toBase64()
    return result(
        'canton-prepared-transaction',
        hash,
        preparedTransactionHash,
        signature,
        wallet.publicKey
    )
}

/**
 * Generates the topology transactions that would onboard a new external
 * party, and has the wallet sign them as typed data (eip712, the
 * CantonTopologyTransactions operation): one signature over their Canton
 * multi-hash, as an owner signs a topology change. Nothing is submitted.
 */
export async function signTopologyTransactions(
    wallet: sdk.dappAPI.Wallet
): Promise<SignedWithoutSubmitting> {
    const { publicKey } = await crypto.subtle.generateKey(
        { name: 'Ed25519' },
        true,
        ['sign', 'verify']
    )
    const generated = await sdk.ledgerApi({
        requestMethod: 'post',
        resource: '/v2/parties/external/generate-topology',
        body: {
            synchronizer: await connectedSynchronizerId(wallet.partyId),
            partyHint: `co-signed-${Date.now()}`,
            publicKey: {
                format: 'CRYPTO_KEY_FORMAT_RAW',
                keyData: toBase64(
                    new Uint8Array(
                        await crypto.subtle.exportKey('raw', publicKey)
                    )
                ),
                keySpec: 'SIGNING_KEY_SPEC_EC_CURVE25519',
            },
            localParticipantObservationOnly: false,
            confirmationThreshold: 1,
            otherConfirmingParticipantUids: [],
            observingParticipantUids: [],
        },
    })
    const topologyTransactions = generated.topologyTransactions ?? []
    const message = cantonTopologyTransactionsTypedData(topologyTransactions)

    const { signature } = await sdk.dappSDK.signMessage({
        message,
        signingPayloadKind: 'eip712',
    })

    return result(
        'eip712',
        await hashCantonTypedData(message),
        generated.multiHash,
        signature,
        wallet.publicKey
    )
}
