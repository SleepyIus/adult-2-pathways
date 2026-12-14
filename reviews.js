/* Optional reading inside a lesson. Files chosen on the web stay in this tab. */
(function () {
  'use strict';
  const {sheets, reviews} = window.ADULT_GUIDES;
  const byScreen = new Map(reviews.map(row => [row.screen, row]));
  const courseNotes = {
    67: 'Plan for mobility early and continue checking for infection during healing. ATI Adult Medical Surgical, ch. 75.',
    89: 'Use 0.12–0.20 seconds for the usual adult PR interval. The sheet starts at 0.10. ATI Adult Medical Surgical, ch. 28, PDF p. 193.',
    105: 'Use the role limits in your course and facility policy when applying these examples.',
    254: 'Follow the prescribed fluid limit and sodium correction plan. A blanket instruction to stop all fluids can be unsafe. ATI Adult Medical Surgical, ch. 77.',
    256: 'Use the comparison for recognition. For treatment, follow the ordered fluid, insulin and potassium protocol in the ATI lesson.',
    352: 'Use laboratory testing to measure potassium. The ECG examples cannot predict an exact blood level.',
    354: 'Confirm which medications to hold with the dialysis team. ATI Adult Medical Surgical, ch. 57, PDF p. 392.'
  };
  const root = document.querySelector('meta[name="local-review-root"]')?.content;
  const localRoot = root && (location.protocol === 'file:' || location.hostname === '127.0.0.1') ? root : null;
  const chosen = new Map();
  const el = (type, className, text) => {
    const node = document.createElement(type);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  function pdfLink(id) {
    const file = sheets[id];
    const path = file.split('/').map(encodeURIComponent).join('/');
    const address = localRoot ? localRoot + path : chosen.get(id);
    if (!address) return null;
    const link = el('a','text-button','Open PDF');
    link.href = address + '#page=1';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', 'Open ' + file.split('/').pop() + ' in a new tab');
    return link;
  }

  function fileControl(id) {
    const area = el('div','sn-file');
    area.dataset.sheet = id;
    const link = pdfLink(id);
    if (link) {
      area.append(link);
      return area;
    }
    const select = el('input');
    select.type = 'file';
    select.accept = 'application/pdf,.pdf';
    const canPickFolder = 'webkitdirectory' in select;
    if (canPickFolder) select.webkitdirectory = true;
    select.hidden = true;
    const pick = el('button','text-button',canPickFolder ? 'Choose my guides folder' : 'Choose my PDF');
    pick.type = 'button';
    const status = el('span','muted',canPickFolder
      ? 'Select “Simple Nursing Study Guides” once for this tab. Files stay on your device.'
      : 'Select the named file to open it on this device.');
    status.setAttribute('role','status');
    pick.onclick = () => select.click();
    select.onchange = () => {
      const files = new Map();
      for (const f of select.files) {
        if (!/\.pdf$/i.test(f.name)) continue;
        const key = canPickFolder ? f.webkitRelativePath.split('/').slice(1).join('/') : f.name;
        files.set(key.normalize('NFC'),f);
      }
      for (const [key, path] of Object.entries(sheets)) {
        if (!canPickFolder && key !== id) continue;
        const file = files.get((canPickFolder ? path : path.split('/').pop()).normalize('NFC'));
        if (!file || chosen.has(key)) continue;
        chosen.set(key, URL.createObjectURL(file));
      }
      select.value = '';
      if (!chosen.has(id)) status.textContent = 'This sheet was not found. Check the folder and filename above.';
      document.querySelectorAll('.sn-file[data-sheet]').forEach(box => {
        if (chosen.has(box.dataset.sheet)) box.replaceWith(fileControl(box.dataset.sheet));
      });
    };
    area.append(pick, select, status);
    return area;
  }

  function reference(row, full) {
    const box = el('div','sn-reference');
    const folder = sheets[row.sheet].split('/');
    const name = folder.pop();
    if (full || (!localRoot && !chosen.has(row.sheet))) {
      box.append(el('div','muted',folder.join(' › ')));
    }
    box.append(el('div','sn-name',name.replace(/\.pdf$/i,'') + ' · p. 1'));
    box.append(el('div','muted',row.section));
    if (courseNotes[row.sheet]) box.append(el('div','sn-course-note',courseNotes[row.sheet]));
    box.append(fileControl(row.sheet));
    return box;
  }

  function mount(main, screen) {
    const row = byScreen.get(screen);
    if (!row) return;
    const card = main.querySelector('.study-card');
    if (!card || card.querySelector('.sn-review')) return;
    const box = el('details','sn-review');
    const summary = el('summary');
    summary.append(el('span','sn-label','Simple Nursing review'),document.createTextNode(' · ' + row.title));
    const cue = el('p','sn-cue',row.text);
    cue.dataset.highlightBlock = 'sn-cue-' + row.sheet;
    box.append(summary, cue, reference(row, false));
    card.insertBefore(box, card.querySelector('.inline-videos, .card-bottom'));
  }

  function appendSources(panel, lesson, auxScreen) {
    const rows = reviews.filter(row => auxScreen ? row.screen === auxScreen : row.lesson === lesson?.id);
    if ((lesson || auxScreen) && !rows.length) return;
    const section = el('section','source-entry sn-sources');
    section.append(el('h3',null,'Simple Nursing study guides'));
    section.append(el('p',null, 'Optional review sheets support the ATI lessons. Use the named section for the study cue. Follow the assigned ATI ranges and course protocols when a shortcut differs.'));
    if (!lesson && !auxScreen) {
      section.append(el('p',null,'Look for Simple Nursing review inside the teaching steps. Open Sources in a lesson to see all its matching sheets.'));
    } else {
      for (const row of rows) {
        const label = row.step ? 'Step ' + row.step + ' · ' : '';
        section.append(el('h4',null,label + row.title), reference(row,true));
      }
    }
    const last = panel.querySelector('.source-entry:last-child');
    panel.insertBefore(section,last);
  }
  window.AdultGuides = {mount, appendSources, hasReview: screen => byScreen.has(screen)};
})();
