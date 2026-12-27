// ABOUTME: Exercises authenticated manual Reel previews and confirmed caption enqueue.
// ABOUTME: Uses real worker routes and D1 with synthetic owners and upstream responses.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { upsertConnection, disconnectConnection } from '../db/connections'
import { applyMigrations, connection, PUBKEY_A, PUBKEY_B, VIDEO_EVENT_ID } from '../db/test-helpers'
import { setPreference } from '../db/preferences'
import worker from '../index'
import type { Env } from '../types'

const url = 'https://divine.video/video/' + VIDEO_EVENT_ID
const target = { connectionId: 'conn_reel', externalAccountId: 'synthetic-reel' }
const options = { ...target, confirmedCaption: 'edited 🎬\n\non Divine\n' + url }
const requestBody = { platforms: ['instagram'], instagramReelOptions: options }
const tag = ['imeta', 'url https://media.divine.video/synthetic.mp4', 'x synthetic-hash']
const source = { id: VIDEO_EVENT_ID, pubkey: PUBKEY_A, kind: 34236, created_at: 2000, content: 'original', tags: [tag], sig: 'f'.repeat(128) }

describe('Reel caption preview and confirmation', () => {
  let env: Env
  let video: typeof source
  let send: ReturnType<typeof vi.fn>
  let duringLookup: () => Promise<unknown>
  function request(body?: unknown) {
    return worker.fetch(new Request('https://crossposter.divine.video/videos/' + VIDEO_EVENT_ID + (body ? '/crossposts' : '/instagram-preview'), {
      headers: { authorization: 'Bearer synthetic-keycast', 'content-type': 'application/json' },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    }), env, {} as ExecutionContext)
  }
  beforeEach(async () => {
    const db = await applyMigrations()
    send = vi.fn()
    video = source
    duringLookup = async () => undefined
    env = {
      DB: db, TOKEN_ENCRYPTION_KEY: 'x'.repeat(32), OAUTH_REDIRECT_BASE: 'https://crossposter.divine.video', CROSSPOST_QUEUE: { send }, KEYCAST_URL: 'https://login.divine.video', FUNNELCAKE_URL: 'https://api.divine.video',
      ENABLE_INSTAGRAM: 'true', INSTAGRAM_CLIENT_ID: 'synthetic', INSTAGRAM_CLIENT_SECRET: 'synthetic',
      ENABLE_X: 'true', TWITTER_CLIENT_ID: 'synthetic', TWITTER_CLIENT_SECRET: 'synthetic',
    } as unknown as Env
    await upsertConnection(db, connection({ platform: 'instagram', id: target.connectionId, externalAccountId: target.externalAccountId }))
    vi.stubGlobal('fetch', async (path: string) => {
      if (path === env.KEYCAST_URL + '/api/nostr') return Response.json({ result: PUBKEY_A })
      if (path !== env.FUNNELCAKE_URL + '/api/videos/' + VIDEO_EVENT_ID) throw Error('unexpected upstream')
      await duringLookup()
      return Response.json({ event: video })
    })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('previews without a job, keeps the legacy placement and never overwrites a duplicate', async () => {
    const response = await request()
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toMatchObject({ ...target, caption: 'original', videoUrl: url, attribution: 'on Divine\n' + url, mediaUrl: tag[1].slice(4) })
    expect(send).not.toHaveBeenCalled()
    const first = await request(requestBody)
    expect(await first.json()).toMatchObject({ jobs: [{ caption: options.confirmedCaption, instagramDestination: null }] })
    const duplicate = await request({ ...requestBody, instagramReelOptions: { ...options, confirmedCaption: 'replacement ' + url } })
    expect(await duplicate.json()).toMatchObject({ jobs: [{ caption: options.confirmedCaption }] })
    expect(send).toHaveBeenCalledOnce()
  })

  it('only changes the selected Reel caption in a mixed request', async () => {
    await upsertConnection(env.DB, connection({ platform: 'x', id: 'conn_x', externalAccountId: 'synthetic-x' }))
    const response = await request({ ...requestBody, platforms: ['instagram', 'x'], instagramDestination: 'reel_feed' })
    expect(await response.json()).toMatchObject({ jobs: [
      { platform: 'instagram', caption: options.confirmedCaption, instagramDestination: 'reel_feed' },
      { platform: 'x', caption: expect.stringContaining('original') },
    ] })
  })

  it.each([
    { pubkey: PUBKEY_B, tags: [tag], status: 403 },
    { pubkey: PUBKEY_A, tags: [tag, ['l', 'vine-archive']], status: 400 },
  ])('refuses ineligible videos on both requests ($status)', async ({ pubkey, tags, status }) => {
    video = { ...source, pubkey, tags }
    expect((await request()).status).toBe(status)
    expect((await request(requestBody)).status).toBe(status)
    expect(send).not.toHaveBeenCalled()
  })

  it.each([
    { instagramDestination: 'story' }, { platforms: ['x'] }, { instagramReelOptions: null },
    ...[null, 'missing link', ' ' + options.confirmedCaption, options.confirmedCaption + '\n', 'a'.repeat(2201) + url].map(confirmedCaption => ({ instagramReelOptions: { ...options, confirmedCaption } })),
  ])('rejects invalid confirmation before enqueue (%#)', async override => {
    expect((await request({ ...requestBody, ...override })).status).toBe(400)
    expect(send).not.toHaveBeenCalled()
  })

  it('rejects changes in placement, account or connection while reviewing', async () => {
    await setPreference(env.DB, { pubkey: PUBKEY_A, platform: 'instagram', connectionId: target.connectionId, mode: 'manual', automaticEnabledAt: null, createdAt: 1000, updatedAt: 1000, instagramDestination: 'story' })
    expect((await request(requestBody)).status).toBe(409)
    const reel = { ...requestBody, instagramDestination: 'reel' }
    expect((await request({ ...reel, instagramReelOptions: { ...options, externalAccountId: 'old' } })).status).toBe(409)
    duringLookup = () => disconnectConnection(env.DB, target.connectionId, PUBKEY_A, 3000)
    expect((await request(reel)).status).toBe(409)
    expect(send).not.toHaveBeenCalled()
  })

  it('respects disabled providers', async () => {
    env.ENABLE_INSTAGRAM = 'false'
    expect((await request()).status).toBe(400)
    expect((await request(requestBody)).status).toBe(400)
    expect(send).not.toHaveBeenCalled()
  })
})
