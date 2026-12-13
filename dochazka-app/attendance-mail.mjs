import {gmailGuest} from './gmail-auth.mjs';
import {createGmailDraft, findGmailDraftUrl, GMAIL_DRAFTS_URL, isDraftRecipient, makeDraft} from './gmail-draft.mjs?v=koncept-1';

export function connectAttendanceMail({clientId, button, status, draftsLink, isOpen, snapshot, build, onIncomplete}) {
  const gmail = gmailGuest(clientId);
  let ready = false, inFlight = false, currentVisit = 0, last = null;

  function showOutcome({outcome, url}) {
    draftsLink.href = url || GMAIL_DRAFTS_URL;
    draftsLink.textContent = outcome === 'saved' ? 'ODESLAT E-MAIL' : 'OTEVŘÍT ROZEPSANÉ';
    draftsLink.hidden = false;
    button.disabled = true;
    button.hidden = true;
    status.textContent = outcome === 'saved'
      ? (url
        ? 'Koncept s výkazem je uložený. Tlačítko otevře přímo koncept v Gmailu. Zprávu odešlete ručně.'
        : 'Koncept s výkazem je uložený. Najdete ho v Rozepsaných v Gmailu.')
      : 'Uložení se nepotvrdilo. Před dalším pokusem zkontrolujte složku Rozepsané.';
  }

  function enable(visit) {
    if (!isOpen(visit)) return;
    if (last && last.key === JSON.stringify(snapshot())) { showOutcome(last); return; }
    draftsLink.hidden = true;
    button.hidden = false;
    button.textContent = 'PŘIPRAVIT E-MAIL';
    button.disabled = inFlight;
    if (inFlight) status.textContent = 'Dokončuji předchozí požadavek…';
  }

  function open(visit) {
    currentVisit = visit;
    status.textContent = '';
    if (ready) { enable(visit); return; }
    button.disabled = true;
    button.textContent = 'NAČÍTÁM GMAIL…';
    gmail.warmUp().then(() => {
      ready = true;
      enable(visit);
    }).catch(error => {
      if (!isOpen(visit)) return;
      button.textContent = 'ZKUSIT GMAIL ZNOVU';
      button.disabled = false;
      status.textContent = error.message;
    });
  }

  async function submit(visit) {
    if (!isOpen(visit) || inFlight) return;
    if (!ready) { open(visit); return; }
    const input = snapshot();
    if (!input.workbook.name || !isDraftRecipient(input.recipient)) {
      onIncomplete();
      return;
    }
    const key = JSON.stringify(input);
    if (last?.key === key) { showOutcome(last); return; }
    inFlight = true;
    button.disabled = true;
    draftsLink.hidden = true;
    status.textContent = 'Vyberte účet pro uložení konceptu.';
    let uploading = false;
    try {
      const token = await gmail.authorize();
      if (!isOpen(visit)) return;
      status.textContent = 'Připravuji výkaz a ukládám koncept…';
      const attachment = await build(input.workbook);
      const payload = await makeDraft({...input, attachment});
      // Changing view while selecting the account or building the workbook cancels the upload.
      if (!isOpen(visit)) return;
      uploading = true;
      const draftId = await createGmailDraft(token, payload);
      const url = await findGmailDraftUrl(token,draftId);
      last = {key, outcome:'saved', url};
      if (isOpen(visit)) showOutcome(last);
    } catch (error) {
      const uncertain = uploading && (error instanceof TypeError || error instanceof SyntaxError ||
        error?.message?.startsWith('Gmail nepotvrdil'));
      if (uncertain) last = {key, outcome:'uncertain'};
      if (isOpen(visit)) {
        if (uncertain) showOutcome(last);
        else status.textContent = error?.message || 'Koncept se nepodařilo uložit.';
      }
    } finally {
      inFlight = false;
      if (isOpen(visit)) {
        if (last?.key !== key) button.disabled = false;
      } else if (isOpen(currentVisit)) {
        status.textContent = '';
        enable(currentVisit);
      }
    }
  }

  return {open, submit};
}
