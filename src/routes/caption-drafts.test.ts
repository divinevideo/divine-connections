// ABOUTME: Executes the browser review and submit handlers served by the Worker.
// ABOUTME: Verifies that only caption text survives closing a manual posting dialog.
import { describe, expect, it, vi } from 'vitest'
import { renderHome } from './health'
import { PUBKEY_A, PUBKEY_B, VIDEO_EVENT_ID } from '../db/test-helpers'
import type { Env } from '../types'

const html = renderHome({} as Env)
const dialogCode = html.slice(html.indexOf('function captionDraftKey('), html.indexOf('function snapchatProfileMarkup('))
const postCode = html.slice(html.indexOf('async function triggerCrosspost('), html.indexOf('async function connectPlatform('))
const account = { id: 'conn_a', platform: 'instagram', status: 'connected', externalAccountId: 'external_a' }
const creatorInfo = { privacy_level_options: ['SELF_ONLY'], max_video_post_duration_sec: 60, creator_username: 'synthetic' }
const videoUrl = 'https://divine.video/video/' + VIDEO_EVENT_ID
const preview = { caption: 'original', mediaUrl: 'https://media.divine.video/example.mp4', durationSeconds: 6, attribution: 'on Divine\n' + videoUrl, videoUrl }

function browser(storage = new Map<string, string>(), owner = PUBKEY_A, target = account, video = VIDEO_EVENT_ID) {
  const handlers = new Map<string, (event: { preventDefault(): void }) => void>()
  const elements = new Map<string, ReturnType<typeof element>>()
  function element(selector: string) {
    return {
      value: '', checked: false, disabled: false, hidden: false, textContent: '', options: [],
      closest: () => ({ insertAdjacentHTML: vi.fn() }),
      addEventListener: (event: string, fn: () => void) => handlers.set(selector + event, fn),
    }
  }
  function field(selector: string) {
    if (!elements.has(selector)) elements.set(selector, element(selector))
    return elements.get(selector)!
  }
  const form = { ...element('form'), querySelector: field }
  const dialog = { ...element('dialog'), style: {}, querySelector: () => form, showModal: vi.fn(), close: vi.fn(), remove: vi.fn() }
  const document = { createElement: () => dialog, body: { appendChild: vi.fn() } }
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  }
  const posts = vi.fn(async (body: any) => {
    const options = body.instagramReelOptions || body.tiktokPostOptions
    return { jobs: [{ platform: target.platform, connectionId: target.id, caption: options.confirmedCaption, status: 'queued' }] }
  })
  const api = async (path: string, request?: RequestInit) => {
    if (request) return posts(JSON.parse(String(request.body)))
    if (path.endsWith('creator-info')) return { creatorInfo, connectionId: target.id }
    return { ...preview, connectionId: target.id, externalAccountId: target.externalAccountId }
  }
  const status = vi.fn()
  const trigger = new Function('pubkey', 'connections', 'document', 'api', 'localStorage', 'setStatus', `
    const escapeHtml = String, instagramDestinationLabel = String, instagramVideoDestination = () => '';
    const renderVideoRows = () => {}, refreshAccount = async () => {}, platformName = String;
    const videoJobs = {}, videoPolls = {}, setTimeout = () => {}, clearTimeout = () => {};
    ${dialogCode}
    ${postCode}
    return triggerCrosspost;
  `)(owner, [target], document, api, localStorage, status)
  const caption = field('[name="confirmedCaption"]')
  caption.value = preview.caption
  const open = async () => {
    const done = trigger(video, target.platform)
    await vi.waitFor(() => expect(dialog.showModal).toHaveBeenCalled(), { interval: 1, timeout: 500 })
    return { done }
  }
  const fire = (key: string) => handlers.get(key)!({ preventDefault() {} })
  return { field, caption, status, posts, fire, open, localStorage }
}

describe('manual caption drafts', () => {
  it.each(['instagram', 'tiktok'])('shows only the current %s account and rejects an older preview', async platform => {
    const refresh = html.slice(html.indexOf('async function refreshAccount()'), html.indexOf('const FUNNELCAKE_BASE'))
    const rows = html.slice(html.indexOf('function renderVideoRows()'), html.indexOf('async function pollJobs('))
    const list = { innerHTML: '' }
    const run = new Function('api', 'list', 'platform', 'video', 'owner', `
      let session, pubkey, connections, preferences, accountLoaded;
      const platforms = [{platform, enabled:true}], videos = [{id:video}], videoJobs = {};
      const getValidSession = async () => ({}), keycastPublicKey = async () => owner, fetchProfile = async () => null;
      const renderAuthControls = () => {}, renderAccount = () => {}, renderConnectRows = () => {}, renderPreferenceRows = () => {}, loadVideos = async () => {};
      const $ = () => list, escapeHtml = String, platformName = String, selectedYouTubeConnection = () => null;
      const instagramVideoDestination = () => 'reel', instagramDestinationSelect = () => '';
      const localStorage = {getItem: key => key.includes('conn_active') ? 'saved' : null};
      ${refresh}
      ${rows}
      ${dialogCode}
      return async () => {
        await refreshAccount();
        renderVideoRows();
        return id => draftAccount(owner, platform, id);
      };
    `)
    const connections = [
      { ...account, platform, createdAt: 10, updatedAt: 30 },
      { ...account, platform, id: 'conn_active', externalAccountId: 'external_active', createdAt: 20, updatedAt: 30 },
      { ...account, platform, id: 'conn_recent', externalAccountId: 'external_recent', createdAt: 25, updatedAt: 25 },
    ]
    const select = await run(async () => ({ connections }), list, platform, VIDEO_EVENT_ID, PUBKEY_A)()
    expect(list.innerHTML.match(/data-crosspost-platform=/g)).toHaveLength(1)
    expect(list.innerHTML).toContain('Resume caption')
    expect(select('conn_active').externalAccountId).toBe('external_active')
    expect(() => select('conn_a')).toThrow('Account changed')
  })

  it('isolates text by owner, source, platform and account and sends nothing on save or cancel', async () => {
    const storage = new Map<string, string>()
    const first = browser(storage)
    const { done } = await first.open()
    const text = '</textarea><b>copy</b> 🎬'
    first.caption.value = text
    first.fire('[data-save-draft]click')
    await done
    expect([...storage.values()]).toEqual([text])
    expect(first.posts).not.toHaveBeenCalled()
    for (const other of [
      browser(storage, PUBKEY_B), browser(storage, PUBKEY_A, account, 'e'.repeat(64)),
      browser(storage, PUBKEY_A, { ...account, platform: 'tiktok' }),
      browser(storage, PUBKEY_A, { ...account, id: 'conn_b' }),
      browser(storage, PUBKEY_A, { ...account, externalAccountId: 'external_b' }),
    ]) {
      const pending = await other.open()
      expect(other.caption.value).toBe('original')
      other.fire('[data-cancel]click')
      await pending.done
      expect(other.posts).not.toHaveBeenCalled()
    }
    const resumed = browser(storage)
    const pending = await resumed.open()
    expect(resumed.caption.value).toBe(text)
    resumed.caption.value = 'edited'
    resumed.fire('formsubmit')
    await pending.done
    expect(resumed.posts).toHaveBeenCalledWith({ platforms: ['instagram'], instagramReelOptions: {
      confirmedCaption: 'edited\n\n' + preview.attribution, connectionId: account.id, externalAccountId: account.externalAccountId,
    } })
    expect(storage.size).toBe(0)
  })

  it('restores even empty TikTok text without restoring privacy or consent and supports discard', async () => {
    const storage = new Map<string, string>()
    const open = () => browser(storage, PUBKEY_A, { ...account, platform: 'tiktok' })
    const first = open()
    const pending = await first.open()
    first.field('[name="privacyLevel"]').value = 'SELF_ONLY'
    first.field('[name="musicUsageConfirmed"]').checked = true
    first.caption.value = ''
    first.fire('[data-save-draft]click')
    await pending.done
    expect([...storage.values()]).toEqual([''])
    expect(first.posts).not.toHaveBeenCalled()
    const next = open()
    const resumed = await next.open()
    expect(next.caption.value).toBe('')
    expect(next.field('[type="submit"]').disabled).toBe(true)
    next.fire('formsubmit')
    expect(next.posts).not.toHaveBeenCalled()
    next.fire('[data-discard-draft]click')
    expect(next.caption.value).toBe('original')
    expect(storage.size).toBe(0)
    next.fire('dialogcancel')
    await resumed.done
    expect(next.posts).not.toHaveBeenCalled()
  })

  it('keeps edits in place when the browser refuses a save or attribution exceeds the limit', async () => {
    const page = browser()
    page.localStorage.setItem = () => { throw Error('quota') }
    const { done } = await page.open()
    page.caption.value = 'a'.repeat(2200)
    page.fire('[data-save-draft]click')
    expect(page.field('[data-draft-status]').textContent).toContain('Could not update')
    page.fire('formsubmit')
    expect(page.field('[type="submit"]').disabled).toBe(true)
    page.fire('dialogcancel')
    await done
    expect(page.posts).not.toHaveBeenCalled()
  })

  it.each(['interrupted', 'existing', 'changed'])('retains a draft after %s submission', async mode => {
    const storage = new Map<string, string>()
    const first = browser(storage)
    const pending = await first.open()
    first.fire('[data-save-draft]click')
    await pending.done
    const page = browser(storage)
    const { done } = await page.open()
    if (mode === 'interrupted') page.posts.mockRejectedValueOnce(Error('offline'))
    if (mode === 'existing') page.posts.mockResolvedValueOnce({ jobs: [{ platform: 'instagram', caption: 'different', connectionId: account.id, status: 'queued' }] })
    if (mode === 'changed') storage.set([...storage.keys()][0], 'newer')
    page.fire('formsubmit')
    if (mode === 'interrupted') await expect(done).rejects.toThrow('offline')
    else await done
    expect([...storage.values()]).toEqual([mode === 'changed' ? 'newer' : 'original'])
  })
})
