// Copyright (c) 2025-2026 Digital Asset (Switzerland) GmbH and/or its affiliates. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { sql } from 'kysely'
import { expect, test } from 'vitest'

import {
    forEachDialect,
    migrateDownThrough,
    migrateUpThrough,
    migrateUpToBefore,
    hasColumn,
    listColumns,
} from '../helpers.ts'
import { insertMessageRaw as insertMessageRaw021 } from '../seeds/021-add-message-kind.ts'
import { insertMessageRaw as insertMessageRaw023 } from '../seeds/023-add-signing-payload-kind.ts'

const TARGET = 23
const TABLE = 'messages_raw'

forEachDialect('migration 023 - signing payload kind', ({ getDb }) => {
    test('adds nullable signing_payload_kind and preserves existing rows', async () => {
        const db = getDb()
        await migrateUpToBefore(db, TARGET)

        await insertMessageRaw021(db, {
            id: 'msg-1',
            kind: 'regular',
            status: 'pending',
            partyId: 'party::1',
            publicKey: 'pk-1',
            message: 'hello',
            userId: 'user1',
            networkId: 'net1',
            createdAt: '2026-05-08T13:00:00.000Z',
        })

        await migrateUpThrough(db, TARGET)

        const cols = await listColumns(db, TABLE)
        const byName = new Map(cols.map((c) => [c.name, c]))
        expect(byName.get('signing_payload_kind')?.nullable).toBe(true)
        expect(byName.get('hashing_scheme_version')?.nullable).toBe(true)

        const rows = await sql`
            SELECT id, message, signing_payload_kind, hashing_scheme_version
            FROM messages_raw
        `.execute(db)
        expect(rows.rows).toHaveLength(1)
        expect(rows.rows[0]).toMatchObject({
            id: 'msg-1',
            message: 'hello',
            signingPayloadKind: null,
            hashingSchemeVersion: null,
        })
    })

    test('down removes signing_payload_kind and hashing_scheme_version and preserves existing rows', async () => {
        const db = getDb()
        await migrateUpThrough(db, TARGET)

        await insertMessageRaw023(db, {
            id: 'msg-2',
            kind: 'regular',
            status: 'pending',
            partyId: 'party::2',
            publicKey: 'pk-2',
            message: 'cHJlcGFyZWQ=',
            signingPayloadKind: 'canton-prepared-transaction',
            hashingSchemeVersion: 'HASHING_SCHEME_VERSION_V3',
            userId: 'user1',
            networkId: 'net1',
            createdAt: '2026-05-08T13:00:00.000Z',
        })

        await migrateDownThrough(db, TARGET)

        expect(await hasColumn(db, TABLE, 'signing_payload_kind')).toBe(false)
        expect(await hasColumn(db, TABLE, 'hashing_scheme_version')).toBe(false)

        const rows = await sql`
            SELECT * FROM messages_raw
        `.execute(db)
        expect(rows.rows).toHaveLength(1)
        expect(rows.rows[0]).toMatchObject({
            id: 'msg-2',
            message: 'cHJlcGFyZWQ=',
        })
        expect(rows.rows[0]).not.toHaveProperty('signingPayloadKind')
        expect(rows.rows[0]).not.toHaveProperty('hashingSchemeVersion')
    })
})
