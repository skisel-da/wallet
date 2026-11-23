// Copyright (c) 2025-2026 Digital Asset (Switzerland) GmbH and/or its affiliates. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Kysely } from 'kysely'

import type { DB } from '../schema.ts'

export async function up(db: Kysely<DB>): Promise<void> {
    await db.schema
        .alterTable('messagesRaw')
        .addColumn('signingPayloadKind', 'text')
        .execute()
    await db.schema
        .alterTable('messagesRaw')
        .addColumn('hashingSchemeVersion', 'text')
        .execute()
}

export async function down(db: Kysely<DB>): Promise<void> {
    await db.schema
        .alterTable('messagesRaw')
        .dropColumn('hashingSchemeVersion')
        .execute()
    await db.schema
        .alterTable('messagesRaw')
        .dropColumn('signingPayloadKind')
        .execute()
}
