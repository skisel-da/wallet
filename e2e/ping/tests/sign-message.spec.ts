// Copyright (c) 2025-2026 Digital Asset (Switzerland) GmbH and/or its affiliates. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
    test,
    expect,
    type WalletGateway,
} from '@canton-network/core-wallet-test-utils'
import type { Page } from '@playwright/test'

import {
    connectPingDapp,
    createPingDappWalletGateway,
} from './ping-test-helpers.ts'

async function openSigningTab(dappPage: Page): Promise<void> {
    await dappPage.getByRole('button', { name: 'Signing', exact: true }).click()
}

function signedWithoutSubmitting(dappPage: Page) {
    return dappPage.getByTestId('signed-without-submitting')
}

// The wallet gateway each test drives, connected with a fresh primary party
let wg: WalletGateway

test.beforeEach(async ({ page: dappPage }) => {
    wg = createPingDappWalletGateway(dappPage)
    await connectPingDapp(wg, dappPage)
    await wg.createWalletIfNotExists({
        partyHint: `signer-${Date.now()}`,
        signingProvider: 'wallet-kernel',
        primary: true,
    })
    await openSigningTab(dappPage)
})

test('dApp: sign a text message', async ({ page: dappPage }) => {
    await wg.approveSignMessage(
        async () => {
            await dappPage.getByLabel('Message to sign').fill('hello wallet')
            await dappPage
                .getByRole('button', { name: 'signMessage', exact: true })
                .click()
        },
        {
            review: async (signMessagePage) => {
                await expect(
                    signMessagePage.getByText('hello wallet'),
                    'the wallet should show the text it is asked to sign'
                ).toBeVisible()
            },
        }
    )

    await expect(
        dappPage.locator('pre').filter({ hasText: '"signature"' }),
        'the dApp should receive a signature for the text'
    ).toBeVisible()
})

test('dApp: sign a prepared transaction without submitting it', async ({
    page: dappPage,
}) => {
    await wg.approveSignMessage(
        () =>
            dappPage
                .getByRole('button', { name: 'sign a prepared Ping' })
                .click(),
        {
            review: async (signMessagePage) => {
                await expect(
                    signMessagePage.getByText(/Canton\.Internal\.Ping:Ping/),
                    'the wallet should show the template of the transaction it decoded'
                ).toBeVisible()
            },
        }
    )

    await test.step('the dApp verifies the signature over its own hash of the transaction', async () => {
        const result = signedWithoutSubmitting(dappPage)
        await expect(result).toContainText(
            '"signingPayloadKind": "canton-prepared-transaction"'
        )
        await expect(
            result,
            "the signature should verify against the party's key, over the hash the participant also computed"
        ).toContainText('"verified": true')
    })
})

test('dApp: sign topology transactions as CantonTopologyTransactions typed data', async ({
    page: dappPage,
}) => {
    await wg.approveSignMessage(
        () =>
            dappPage
                .getByRole('button', { name: 'sign topology transactions' })
                .click(),
        {
            review: async (signMessagePage) => {
                await expect(
                    signMessagePage.getByText('Party to participant'),
                    'the wallet should show the topology transactions it decoded'
                ).toBeVisible()
            },
        }
    )

    await test.step('the dApp verifies the signature over its own multi-hash of the transactions', async () => {
        const result = signedWithoutSubmitting(dappPage)
        await expect(result).toContainText('"signingPayloadKind": "eip712"')
        await expect(
            result,
            "the signature should verify against the party's key, over the multi-hash the participant also computed"
        ).toContainText('"verified": true')
    })
})
