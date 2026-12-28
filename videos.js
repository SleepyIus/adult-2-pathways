(function () {
  'use strict';
  const videos = window.ADULT_VIDEOS || [];
  const byId = new Map(videos.map(video => [video.id, video]));
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  function duration(value) {
    const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value || '');
    if (!match) return '';
    const minutes = Number(match[1] || 0) * 60 + Number(match[2] || 0);
    return `${minutes}:${String(Number(match[3] || 0)).padStart(2, '0')}`;
  }
  function card(video) {
    const time = duration(video.duration);
    return `<section class="video-card" data-video-id="${escape(video.id)}" aria-label="Video explanation: ${escape(video.title)}">
      <p class="eyebrow">Watch this concept · ${escape(video.creator)}${time ? ` · ${time}` : ''}</p>
      <h3>${escape(video.title)}</h3><p class="video-focus">${escape(video.focus)}</p>
      <div class="button-row"><button class="secondary video-load" type="button" aria-label="Watch here: ${escape(video.title)}">Watch here</button>
      <button class="secondary video-stop" type="button" hidden>Close player</button>
      <a class="text-button" href="${escape(video.watchUrl)}" target="_blank" rel="noopener noreferrer">${video.provider === 'youtube' ? 'Open on YouTube' : 'Open on Level Up RN'}<span class="sr-only">: ${escape(video.title)} (new tab)</span></a>
      ${video.sourceUrl !== video.watchUrl ? `<a class="text-button" href="${escape(video.sourceUrl)}" target="_blank" rel="noopener noreferrer">Creator’s lesson page<span class="sr-only"> (new tab)</span></a>` : ''}</div>
      <div class="video-frame" hidden></div>
      <p class="video-fallback muted" hidden>If playback is unavailable here, use the original video link above.</p>
    </section>`;
  }
  function stopPlayers(root) {
    root.querySelectorAll('.video-card').forEach(card => {
      const frame = card.querySelector('.video-frame');
      frame.replaceChildren();
      frame.hidden = true;
      card.querySelector('.video-load').hidden = false;
      card.querySelector('.video-stop').hidden = true;
      card.querySelector('.video-fallback').hidden = true;
    });
  }
  function wire(root) {
    root.addEventListener('click', event => {
      const button = event.target.closest('.video-load,.video-stop');
      if (!button || !root.contains(button)) return;
      if (button.classList.contains('video-stop')) {
        const load = button.closest('.video-card').querySelector('.video-load');
        stopPlayers(root); load.focus(); return;
      }
      const card = button.closest('.video-card');
      const video = byId.get(card.dataset.videoId);
      if (!video) return;
      stopPlayers(root);
      const iframe = document.createElement('iframe');
      const url = new URL(video.embedUrl);
      // Keep players user-initiated and retain their native controls and captions.
      url.searchParams.set('autoplay', '0');
      if (video.provider === 'youtube') {
        url.searchParams.set('playsinline', '1');
        if (/^https?:$/.test(location.protocol)) url.searchParams.set('origin', location.origin);
      } else {
        url.searchParams.set('dnt', '1');
        url.searchParams.set('playsinline', '1');
      }
      iframe.src = url.href;
      iframe.title = `${video.creator}: ${video.title}`;
      iframe.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      const frame = card.querySelector('.video-frame');
      frame.hidden = false; frame.append(iframe);
      card.querySelector('.video-load').hidden = true;
      card.querySelector('.video-stop').hidden = false;
      card.querySelector('.video-fallback').hidden = false;
      iframe.focus();
    });
  }
  function mountStep(main, lessonId, stepId) {
    const studyCard = main.querySelector('.lesson-shell .study-card');
    if (!studyCard) return;
    studyCard.querySelector('.inline-videos')?.remove();
    const related = videos.filter(video => video.placements?.some(place => place.lessonId === lessonId && place.stepId === stepId));
    if (!related.length) return;
    const section = document.createElement('div');
    section.className = 'inline-videos';
    section.innerHTML = related.map(card).join('');
    // Keep the video inside this idea's card, before Sources and Next.
    // Stable teaching step IDs preserve reading and answer records.
    studyCard.insertBefore(section, studyCard.querySelector('.card-bottom'));
    wire(section);
  }
  window.AdultVideos = { mountStep, card, wire };
})();
