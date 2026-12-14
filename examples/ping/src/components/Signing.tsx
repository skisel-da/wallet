// Copyright (c) 2025-2026 Digital Asset (Switzerland) GmbH and/or its affiliates. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import * as sdk from '@canton-network/dapp-sdk'
import { useContext, useState } from 'react'

import { ErrorContext } from '../ErrorContext.ts'
import {
    type SignedWithoutSubmitting,
    signPreparedPing,
    signTopologyTransactions,
} from '../signing/sign-without-submitting.ts'
import { prettyjson } from '../utils.ts'

export function Signing(props: {
    connectResult?: sdk.dappAPI.ConnectResult
    primaryWallet?: sdk.dappAPI.Wallet
}) {
    const { setErrorMsg } = useContext(ErrorContext)
    const [message, setMessage] = useState('')
    const [loading, setLoading] = useState(false)
    const [result, setResult] = useState<sdk.dappAPI.SignMessageResult>()
    const [signedWithoutSubmitting, setSignedWithoutSubmitting] =
        useState<SignedWithoutSubmitting>()

    const connected = props.connectResult?.isConnected ?? false

    function signMessage() {
        setErrorMsg('')
        setResult(undefined)
        setLoading(true)

        sdk.dappSDK
            .signMessage({ message })
            .then((response) => {
                setResult(response)
            })
            .catch((err) => {
                console.error('Error signing message:', err)
                setErrorMsg(
                    err instanceof Error ? err.message : JSON.stringify(err)
                )
            })
            .finally(() => {
                setLoading(false)
            })
    }

    function signWithoutSubmitting(
        sign: (wallet: sdk.dappAPI.Wallet) => Promise<SignedWithoutSubmitting>
    ) {
        const wallet = props.primaryWallet
        if (!wallet) return
        setErrorMsg('')
        setSignedWithoutSubmitting(undefined)
        setLoading(true)

        sign(wallet)
            .then(setSignedWithoutSubmitting)
            .catch((err) => {
                console.error('Error signing without submitting:', err)
                setErrorMsg(
                    err instanceof Error ? err.message : JSON.stringify(err)
                )
            })
            .finally(() => {
                setLoading(false)
            })
    }

    return (
        connected && (
            <div className="card">
                <h2>Signing</h2>
                <div
                    style={{
                        display: 'flex',
                        gap: '10px',
                        justifyContent: 'center',
                        alignItems: 'center',
                    }}
                >
                    <input
                        type="text"
                        aria-label="Message to sign"
                        placeholder="Message to sign"
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        disabled={loading}
                        style={{ flex: 1, maxWidth: '400px' }}
                    />
                    <button
                        disabled={loading || !message}
                        onClick={signMessage}
                    >
                        signMessage
                    </button>
                </div>

                <h3>Sign without submitting</h3>
                <p>
                    The wallet signs Canton data it decodes and hashes itself,
                    and submits nothing. The dApp checks the signature over its
                    own hash, with the party's key.
                </p>
                <div
                    style={{
                        display: 'flex',
                        gap: '10px',
                        justifyContent: 'center',
                    }}
                >
                    <button
                        disabled={loading || !props.primaryWallet}
                        onClick={() => signWithoutSubmitting(signPreparedPing)}
                    >
                        sign a prepared Ping
                    </button>
                    <button
                        disabled={loading || !props.primaryWallet}
                        onClick={() =>
                            signWithoutSubmitting(signTopologyTransactions)
                        }
                    >
                        sign topology transactions
                    </button>
                </div>

                {loading && <p>Loading...</p>}

                {signedWithoutSubmitting && (
                    <div>
                        <h3>Signed without submitting</h3>
                        <div className="terminal-display">
                            <pre data-testid="signed-without-submitting">
                                {prettyjson(signedWithoutSubmitting)}
                            </pre>
                        </div>
                    </div>
                )}

                {result && (
                    <div>
                        <h3>Result</h3>
                        <div className="terminal-display">
                            <pre>{prettyjson(result)}</pre>
                        </div>
                    </div>
                )}
            </div>
        )
    )
}
