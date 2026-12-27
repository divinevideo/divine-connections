// ABOUTME: Adds opt-in caption drafts to the hosted manual posting dialogs.
// ABOUTME: Stores only text in this browser and keeps every publishing choice separate.
export const captionDraftScript = String.raw`
      function captionDraftKey(owner, videoId, account) {
        const scope = [owner, videoId, account.platform, account.id, account.externalAccountId];
        if (!scope.every(value => typeof value === 'string' && value)) throw new Error('Reload your connected account.');
        return 'divine.caption.v1.' + JSON.stringify(scope);
      }

      function hasCaptionDraft(videoId, account) {
        try { return localStorage.getItem(captionDraftKey(pubkey, videoId, account)) !== null; }
        catch { return false; }
      }

      function draftAccount(owner, platform, connectionId) {
        const account = connections.find(item => item.platform === platform && item.status === 'connected' && item.id === connectionId);
        if (owner !== pubkey || !account) throw new Error('Account changed. Reload before reviewing.');
        return account;
      }

      function attachCaptionDraft(form, key, finish, refresh) {
        const field = form.querySelector('[name="confirmedCaption"]');
        const original = field.value;
        field.closest('label').insertAdjacentHTML('afterend',
          '<div><button type="button" data-save-draft>Save caption and close</button> ' +
          '<button type="button" data-discard-draft>Discard saved caption</button>' +
          '<small role="status" data-draft-status></small></div>');
        const status = form.querySelector('[data-draft-status]');
        const discard = form.querySelector('[data-discard-draft]');
        const save = form.querySelector('[data-save-draft]');
        const note = 'Only the caption is saved on this browser. It stays here after sign-out. Saving does not post or pause automatic sharing.';
        discard.hidden = true;
        let saved;
        try {
          saved = localStorage.getItem(key);
          if (saved !== null) {
            field.value = saved;
            discard.hidden = false;
          }
          status.textContent = (saved === null ? '' : 'Saved caption restored. ') + note;
        } catch {
          save.disabled = true;
          status.textContent = 'Browser storage unavailable. You can still edit this caption.';
        }
        function update(value) {
          try {
            if (localStorage.getItem(key) !== saved) {
              status.textContent = 'Draft changed in another tab. Copy your edits and reopen to review.';
              return false;
            }
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
            saved = value;
            return true;
          } catch {
            status.textContent = 'Could not update this draft. Copy your edits before closing.';
            return false;
          }
        }
        save.addEventListener('click', () => {
          if (!update(field.value)) return;
          finish(null);
          setStatus('Caption saved on this browser.');
        });
        discard.addEventListener('click', () => {
          if (!update(null)) return;
          discard.hidden = true;
          field.value = original;
          status.textContent = 'Saved caption discarded. ' + note;
          refresh();
        });
        refresh();
        // Remove only the revision we opened and only after a matching job returns.
        return () => {
          try { if (saved !== null && localStorage.getItem(key) === saved) localStorage.removeItem(key); }
          catch { setStatus('Could not clear the saved caption on this browser.', 'error'); }
        };
      }

      async function confirmReel(videoId, destination) {
        const owner = pubkey;
        const preview = await api('/videos/' + videoId + '/instagram-preview');
        const account = draftAccount(owner, 'instagram', preview.connectionId);
        if (account.externalAccountId !== preview.externalAccountId) throw new Error('Reload your Instagram account.');
        const key = captionDraftKey(owner, videoId, account);
        const dialog = document.createElement('dialog');
        dialog.style.cssText = 'max-width:620px;width:90%;max-height:90vh;overflow:auto;background:var(--surface,#fff);color:var(--text,#111);border-radius:16px;padding:24px';
        dialog.innerHTML = '<form style="display:grid;gap:14px;max-width:560px;color:inherit">' +
          '<h2>Review Instagram Reel</h2><p>' + escapeHtml(account.externalAccountName || account.externalAccountId) + ' · ' + escapeHtml(instagramDestinationLabel(destination)) + '</p>' +
          '<video controls playsinline preload="metadata" style="width:100%;max-height:280px" src="' + escapeHtml(preview.mediaUrl) + '"></video>' +
          '<label>Caption <textarea name="confirmedCaption" rows="5" style="display:block;width:100%"></textarea></label>' +
          '<small data-credit style="white-space:pre-wrap;overflow-wrap:anywhere"></small><small data-length aria-live="polite"></small>' +
          '<div><button type="button" data-cancel>Cancel</button> <button type="submit">Post Reel</button></div></form>';
        document.body.appendChild(dialog);
        const form = dialog.querySelector('form');
        const field = form.querySelector('[name="confirmedCaption"]');
        field.value = preview.caption;
        const refresh = () => {
          const text = field.value.trim();
          const credit = text.includes(preview.videoUrl) ? '' : preview.attribution;
          const caption = [text, credit].filter(Boolean).join('\n\n');
          form.querySelector('[data-credit]').textContent = credit ? 'Included below your caption\n' + credit : '';
          form.querySelector('[data-length]').textContent = caption.length + ' / 2200 characters';
          form.querySelector('[type="submit"]').disabled = caption.length > 2200;
          return caption;
        };
        return new Promise((resolve) => {
          const finish = value => { dialog.close(); dialog.remove(); resolve(value); };
          const clearDraft = attachCaptionDraft(form, key, finish, refresh);
          field.addEventListener('input', refresh);
          dialog.addEventListener('cancel', event => { event.preventDefault(); finish(null); });
          form.querySelector('[data-cancel]').addEventListener('click', () => finish(null));
          form.addEventListener('submit', event => {
            event.preventDefault();
            const confirmedCaption = refresh();
            if (confirmedCaption.length <= 2200) finish({ clearDraft, options: {
              confirmedCaption, connectionId: preview.connectionId, externalAccountId: preview.externalAccountId,
            } });
          });
          dialog.showModal();
        });
      }
`
