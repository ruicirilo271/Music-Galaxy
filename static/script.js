const state = {
  currentArtist: null,
  currentAlbum: null,
  currentTracks: [],
  queue: [],
  queueIndex: -1,
  youtubePlayer: null,
  youtubeReady: false,
  currentCandidates: [],
  candidateIndex: 0,
  playlists: loadPlaylists(),
  activePlaylistName: null,
  isPlaying: false,
};

const el = {
  artistForm: document.getElementById("artistForm"),
  artistInput: document.getElementById("artistInput"),
  healthText: document.getElementById("healthText"),
  messageBox: document.getElementById("messageBox"),
  artistsGrid: document.getElementById("artistsGrid"),
  albumsGrid: document.getElementById("albumsGrid"),
  albumsTitle: document.getElementById("albumsTitle"),
  tracksTitle: document.getElementById("tracksTitle"),
  tracksList: document.getElementById("tracksList"),
  albumInfo: document.getElementById("albumInfo"),
  playAlbumBtn: document.getElementById("playAlbumBtn"),
  addSelectedBtn: document.getElementById("addSelectedBtn"),
  nowTitle: document.getElementById("nowTitle"),
  nowArtist: document.getElementById("nowArtist"),
  nowYoutube: document.getElementById("nowYoutube"),
  prevBtn: document.getElementById("prevBtn"),
  toggleBtn: document.getElementById("toggleBtn"),
  nextBtn: document.getElementById("nextBtn"),
  queueCount: document.getElementById("queueCount"),
  queuePosition: document.getElementById("queuePosition"),
  playlistSelector: document.getElementById("playlistSelector"),
  activePlaylistPanel: document.getElementById("activePlaylistPanel"),
  newPlaylistBtn: document.getElementById("newPlaylistBtn"),
  videoPlaceholder: document.getElementById("videoPlaceholder"),
};

document.addEventListener("DOMContentLoaded", () => {
  boot();
});

function boot() {
  checkHealth();
  renderPlaylists();

  el.artistForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = el.artistInput.value.trim();
    if (!query) {
      showMessage("Escreve o nome de um artista.", "warn");
      return;
    }
    await searchArtists(query);
  });

  el.playAlbumBtn.addEventListener("click", () => {
    if (!state.currentTracks.length) return;
    setQueue(state.currentTracks, 0);
    playQueueIndex(0);
  });

  el.addSelectedBtn.addEventListener("click", addSelectedTracksToPlaylist);

  el.prevBtn.addEventListener("click", playPrevious);
  el.nextBtn.addEventListener("click", playNext);
  el.toggleBtn.addEventListener("click", togglePlayPause);

  el.newPlaylistBtn.addEventListener("click", createPlaylist);
}

function onYouTubeIframeAPIReady() {
  state.youtubePlayer = new YT.Player("youtube-player", {
    height: "118",
    width: "210",
    playerVars: {
      playsinline: 1,
      rel: 0,
      modestbranding: 1,
      controls: 1,
    },
    events: {
      onReady: () => {
        state.youtubeReady = true;
      },
      onStateChange: onPlayerStateChange,
      onError: onPlayerError,
    },
  });
}

window.onYouTubeIframeAPIReady = onYouTubeIframeAPIReady;

async function checkHealth() {
  try {
    const data = await api("/api/health");
    el.healthText.textContent = data.youtube_api_key_ready
      ? `YouTube API pronta · iTunes país: ${data.itunes_country}`
      : "Falta YOUTUBE_API_KEY no ambiente.";
    el.healthText.className = data.youtube_api_key_ready ? "ok-text" : "warn-text";
  } catch {
    el.healthText.textContent = "Não consegui verificar o backend.";
    el.healthText.className = "warn-text";
  }
}

async function searchArtists(query) {
  showMessage("A procurar artistas no iTunes...", "info");
  clearAlbumsAndTracks();
  el.artistsGrid.innerHTML = skeletonCards(6);

  try {
    const data = await api(`/api/search-artists?q=${encodeURIComponent(query)}`);
    el.artistsGrid.innerHTML = "";

    if (!data.artists.length) {
      el.artistsGrid.innerHTML = `<div class="empty-state">Não encontrei artistas para “${escapeHtml(query)}”.</div>`;
      showMessage("Tenta outro nome de artista.", "warn");
      return;
    }

    data.artists.forEach((artist) => {
      const card = document.createElement("button");
      card.className = "artist-card";
      card.innerHTML = `
        <span class="artist-orb">${initials(artist.artistName)}</span>
        <strong>${escapeHtml(artist.artistName)}</strong>
        <small>${escapeHtml(artist.primaryGenreName || "Music")}</small>
      `;
      card.addEventListener("click", () => loadAlbums(artist));
      el.artistsGrid.appendChild(card);
    });

    showMessage(`Encontrei ${data.artists.length} artista(s). Clica num para ver os álbuns.`, "success");
  } catch (error) {
    el.artistsGrid.innerHTML = "";
    showMessage(error.message, "error");
  }
}

async function loadAlbums(artist) {
  state.currentArtist = artist;
  state.currentAlbum = null;
  state.currentTracks = [];

  el.albumsTitle.textContent = `Álbuns de ${artist.artistName}`;
  el.albumsGrid.innerHTML = skeletonCards(8);
  clearTracksOnly();
  showMessage(`A buscar álbuns de ${artist.artistName} no iTunes...`, "info");

  try {
    const data = await api(`/api/artist/${artist.artistId}/albums`);
    el.albumsGrid.innerHTML = "";

    if (!data.albums.length) {
      el.albumsGrid.innerHTML = `<div class="empty-state">Não encontrei álbuns para este artista.</div>`;
      showMessage("Sem álbuns encontrados no iTunes.", "warn");
      return;
    }

    data.albums.forEach((album) => {
      const card = document.createElement("button");
      card.className = "album-card";
      card.innerHTML = `
        <img src="${album.artworkUrl100 || defaultCover()}" alt="">
        <span class="album-shine"></span>
        <strong>${escapeHtml(album.collectionName)}</strong>
        <small>${escapeHtml(album.releaseDate || "Sem data")} · ${album.trackCount || "?"} faixas</small>
      `;
      card.addEventListener("click", () => loadTracks(album));
      el.albumsGrid.appendChild(card);
    });

    showMessage(`${data.albums.length} álbum/álbuns carregados.`, "success");
  } catch (error) {
    el.albumsGrid.innerHTML = "";
    showMessage(error.message, "error");
  }
}

async function loadTracks(album) {
  state.currentAlbum = album;
  el.tracksTitle.textContent = album.collectionName;
  el.tracksList.innerHTML = skeletonTracks(10);
  el.albumInfo.classList.add("hidden");
  el.playAlbumBtn.disabled = true;
  el.addSelectedBtn.disabled = true;

  showMessage(`A buscar faixas de “${album.collectionName}” no iTunes...`, "info");

  try {
    const data = await api(`/api/album/${album.collectionId}/tracks`);
    state.currentTracks = data.tracks.map((track) => ({
      ...track,
      uid: makeTrackUid(track),
      artworkUrl100: track.artworkUrl100 || album.artworkUrl100,
    }));

    renderAlbumInfo(data.album || album);
    renderTracks();

    if (!state.currentTracks.length) {
      showMessage("Este álbum não devolveu faixas no iTunes.", "warn");
      return;
    }

    el.playAlbumBtn.disabled = false;
    el.addSelectedBtn.disabled = false;
    showMessage(`${state.currentTracks.length} música(s) carregadas. Podes ouvir todas ou escolher uma.`, "success");
  } catch (error) {
    el.tracksList.innerHTML = "";
    showMessage(error.message, "error");
  }
}

function renderAlbumInfo(album) {
  el.albumInfo.classList.remove("hidden");
  el.albumInfo.innerHTML = `
    <img src="${album.artworkUrl100 || defaultCover()}" alt="">
    <div>
      <strong>${escapeHtml(album.collectionName || "Álbum")}</strong>
      <span>${escapeHtml(album.artistName || "")}</span>
      <small>${escapeHtml(album.releaseDate || "Sem data")} · ${escapeHtml(album.primaryGenreName || "Music")}</small>
    </div>
  `;
}

function renderTracks() {
  el.tracksList.innerHTML = "";

  if (!state.currentTracks.length) {
    el.tracksList.innerHTML = `<div class="empty-state">Clica num álbum para carregar as músicas.</div>`;
    return;
  }

  state.currentTracks.forEach((track, index) => {
    const row = document.createElement("div");
    row.className = "track-row";
    row.innerHTML = `
      <label class="check-wrap">
        <input type="checkbox" class="track-check" data-index="${index}">
        <span></span>
      </label>
      <button class="track-main" type="button">
        <strong>${String(track.trackNumber || index + 1).padStart(2, "0")}. ${escapeHtml(track.trackName)}</strong>
        <small>${escapeHtml(track.artistName)} · ${escapeHtml(track.collectionName)} · ${escapeHtml(track.duration || "")}</small>
      </button>
      <button class="mini-btn play-track">Ouvir</button>
      <button class="mini-btn add-track">+ Playlist</button>
    `;

    row.querySelector(".track-main").addEventListener("click", () => {
      setQueue(state.currentTracks, index);
      playQueueIndex(index);
    });

    row.querySelector(".play-track").addEventListener("click", () => {
      setQueue(state.currentTracks, index);
      playQueueIndex(index);
    });

    row.querySelector(".add-track").addEventListener("click", () => {
      addTracksToActivePlaylist([track]);
    });

    el.tracksList.appendChild(row);
  });
}

function setQueue(tracks, startIndex = 0) {
  state.queue = tracks.map((track) => ({ ...track, uid: makeTrackUid(track) }));
  state.queueIndex = startIndex;
  updateQueueUI();
}

async function playQueueIndex(index) {
  if (index < 0 || index >= state.queue.length) return;

  state.queueIndex = index;
  const track = state.queue[index];

  el.nowTitle.textContent = track.trackName;
  el.nowArtist.textContent = `${track.artistName} · ${track.collectionName}`;
  el.nowYoutube.textContent = "A procurar no YouTube...";
  el.toggleBtn.textContent = "⏸";
  state.isPlaying = true;
  updateQueueUI();

  try {
    const url = `/api/youtube/search?artist=${encodeURIComponent(track.artistName)}&track=${encodeURIComponent(track.trackName)}&album=${encodeURIComponent(track.collectionName || "")}`;
    const data = await api(url);

    state.currentCandidates = data.videos || [];
    state.candidateIndex = 0;

    if (!state.currentCandidates.length) {
      throw new Error("Não encontrei vídeos no YouTube para esta música.");
    }

    loadCurrentCandidate();
  } catch (error) {
    el.nowYoutube.textContent = error.message;
    showMessage(error.message, "error");
  }
}

function loadCurrentCandidate() {
  const candidate = state.currentCandidates[state.candidateIndex];
  if (!candidate) {
    showMessage("Todos os vídeos encontrados deram erro. A passar à próxima música.", "warn");
    playNext();
    return;
  }

  el.videoPlaceholder.style.display = "none";
  el.nowYoutube.textContent = `${candidate.title} · ${candidate.channelTitle}`;

  if (state.youtubeReady && state.youtubePlayer && state.youtubePlayer.loadVideoById) {
    state.youtubePlayer.loadVideoById(candidate.videoId);
    state.youtubePlayer.playVideo();
  } else {
    setTimeout(loadCurrentCandidate, 500);
  }
}

function onPlayerStateChange(event) {
  if (!window.YT) return;

  if (event.data === YT.PlayerState.ENDED) {
    playNext();
  }

  if (event.data === YT.PlayerState.PLAYING) {
    state.isPlaying = true;
    el.toggleBtn.textContent = "⏸";
  }

  if (event.data === YT.PlayerState.PAUSED) {
    state.isPlaying = false;
    el.toggleBtn.textContent = "▶";
  }
}

function onPlayerError() {
  state.candidateIndex += 1;
  const nextCandidate = state.currentCandidates[state.candidateIndex];

  if (nextCandidate) {
    el.nowYoutube.textContent = "Vídeo indisponível. A tentar outro resultado...";
    setTimeout(loadCurrentCandidate, 600);
  } else {
    el.nowYoutube.textContent = "Vídeo indisponível. A passar à próxima música...";
    setTimeout(playNext, 800);
  }
}

function playNext() {
  if (!state.queue.length) return;
  const next = state.queueIndex + 1;

  if (next >= state.queue.length) {
    state.queueIndex = -1;
    state.isPlaying = false;
    el.toggleBtn.textContent = "▶";
    updateQueueUI();
    showMessage("Fim da fila.", "info");
    return;
  }

  playQueueIndex(next);
}

function playPrevious() {
  if (!state.queue.length) return;
  const previous = state.queueIndex <= 0 ? 0 : state.queueIndex - 1;
  playQueueIndex(previous);
}

function togglePlayPause() {
  if (!state.youtubePlayer || !state.youtubeReady) return;

  if (state.isPlaying) {
    state.youtubePlayer.pauseVideo();
  } else {
    if (state.queueIndex === -1 && state.queue.length) {
      playQueueIndex(0);
    } else {
      state.youtubePlayer.playVideo();
    }
  }
}

function updateQueueUI() {
  const count = state.queue.length;
  el.queueCount.textContent = `${count} música${count === 1 ? "" : "s"}`;

  if (state.queueIndex >= 0 && count) {
    el.queuePosition.textContent = `${state.queueIndex + 1}/${count}`;
  } else {
    el.queuePosition.textContent = "—";
  }
}

function createPlaylist() {
  const name = prompt("Nome da nova playlist:");
  const clean = (name || "").trim();

  if (!clean) return;

  if (state.playlists[clean]) {
    showMessage("Já existe uma playlist com esse nome.", "warn");
    state.activePlaylistName = clean;
    renderPlaylists();
    return;
  }

  state.playlists[clean] = [];
  state.activePlaylistName = clean;
  savePlaylists();
  renderPlaylists();
  showMessage(`Playlist “${clean}” criada.`, "success");
}

function addSelectedTracksToPlaylist() {
  const checked = [...document.querySelectorAll(".track-check:checked")];
  const tracks = checked.map((input) => state.currentTracks[Number(input.dataset.index)]).filter(Boolean);

  if (!tracks.length) {
    showMessage("Seleciona pelo menos uma música.", "warn");
    return;
  }

  addTracksToActivePlaylist(tracks);
  checked.forEach((input) => (input.checked = false));
}

function addTracksToActivePlaylist(tracks) {
  if (!state.activePlaylistName) {
    createPlaylist();
  }

  if (!state.activePlaylistName) return;

  const playlist = state.playlists[state.activePlaylistName] || [];
  let added = 0;

  tracks.forEach((track) => {
    const uid = makeTrackUid(track);
    const exists = playlist.some((item) => makeTrackUid(item) === uid);

    if (!exists) {
      playlist.push({ ...track, uid });
      added += 1;
    }
  });

  state.playlists[state.activePlaylistName] = playlist;
  savePlaylists();
  renderPlaylists();

  showMessage(`${added} música(s) adicionada(s) à playlist “${state.activePlaylistName}”.`, added ? "success" : "warn");
}

function renderPlaylists() {
  const names = Object.keys(state.playlists);

  if (!state.activePlaylistName && names.length) {
    state.activePlaylistName = names[0];
  }

  el.playlistSelector.innerHTML = "";

  if (!names.length) {
    el.playlistSelector.innerHTML = `<p class="empty-mini">Ainda não tens playlists.</p>`;
  } else {
    names.forEach((name) => {
      const btn = document.createElement("button");
      btn.className = name === state.activePlaylistName ? "playlist-pill active" : "playlist-pill";
      btn.textContent = `${name} (${state.playlists[name].length})`;
      btn.addEventListener("click", () => {
        state.activePlaylistName = name;
        renderPlaylists();
      });
      el.playlistSelector.appendChild(btn);
    });
  }

  renderActivePlaylist();
}

function renderActivePlaylist() {
  const name = state.activePlaylistName;

  if (!name) {
    el.activePlaylistPanel.innerHTML = `<p class="empty-mini">Cria uma playlist e adiciona músicas.</p>`;
    return;
  }

  const tracks = state.playlists[name] || [];

  el.activePlaylistPanel.innerHTML = `
    <div class="playlist-head">
      <strong>${escapeHtml(name)}</strong>
      <button class="danger-btn" id="deletePlaylistBtn">Apagar</button>
    </div>

    <button class="wide-btn" id="playPlaylistBtn" ${tracks.length ? "" : "disabled"}>Ouvir playlist</button>

    <div class="playlist-tracks">
      ${
        tracks.length
          ? tracks.map((track, index) => `
            <div class="playlist-track">
              <button class="playlist-track-main" data-index="${index}">
                <strong>${escapeHtml(track.trackName)}</strong>
                <small>${escapeHtml(track.artistName)}</small>
              </button>
              <button class="remove-track" data-index="${index}">×</button>
            </div>
          `).join("")
          : `<p class="empty-mini">Playlist vazia.</p>`
      }
    </div>
  `;

  document.getElementById("deletePlaylistBtn").addEventListener("click", () => {
    if (!confirm(`Apagar a playlist “${name}”?`)) return;
    delete state.playlists[name];
    state.activePlaylistName = Object.keys(state.playlists)[0] || null;
    savePlaylists();
    renderPlaylists();
  });

  document.getElementById("playPlaylistBtn").addEventListener("click", () => {
    setQueue(tracks, 0);
    playQueueIndex(0);
  });

  [...el.activePlaylistPanel.querySelectorAll(".playlist-track-main")].forEach((btn) => {
    btn.addEventListener("click", () => {
      const index = Number(btn.dataset.index);
      setQueue(tracks, index);
      playQueueIndex(index);
    });
  });

  [...el.activePlaylistPanel.querySelectorAll(".remove-track")].forEach((btn) => {
    btn.addEventListener("click", () => {
      const index = Number(btn.dataset.index);
      state.playlists[name].splice(index, 1);
      savePlaylists();
      renderPlaylists();
    });
  });
}

function loadPlaylists() {
  try {
    return JSON.parse(localStorage.getItem("super_deus_playlists") || "{}");
  } catch {
    return {};
  }
}

function savePlaylists() {
  localStorage.setItem("super_deus_playlists", JSON.stringify(state.playlists));
}

function clearAlbumsAndTracks() {
  state.currentArtist = null;
  state.currentAlbum = null;
  state.currentTracks = [];
  el.albumsTitle.textContent = "Álbuns";
  el.albumsGrid.innerHTML = "";
  clearTracksOnly();
}

function clearTracksOnly() {
  state.currentAlbum = null;
  state.currentTracks = [];
  el.tracksTitle.textContent = "Músicas";
  el.tracksList.innerHTML = `<div class="empty-state">Clica num álbum para carregar as músicas.</div>`;
  el.albumInfo.classList.add("hidden");
  el.playAlbumBtn.disabled = true;
  el.addSelectedBtn.disabled = true;
}

async function api(url) {
  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.ok === false) {
    throw new Error(data.error || `Erro ${response.status}`);
  }

  return data;
}

function showMessage(text, type = "info") {
  el.messageBox.textContent = text;
  el.messageBox.className = `message-box ${type}`;

  clearTimeout(showMessage.timer);
  showMessage.timer = setTimeout(() => {
    el.messageBox.classList.add("hidden");
  }, 6500);
}

function skeletonCards(count) {
  return Array.from({ length: count }, () => `<div class="skeleton-card"></div>`).join("");
}

function skeletonTracks(count) {
  return Array.from({ length: count }, () => `<div class="skeleton-track"></div>`).join("");
}

function initials(name) {
  return String(name || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function defaultCover() {
  return "https://placehold.co/600x600/151019/f3c96b?text=Album";
}

function makeTrackUid(track) {
  return [
    track.trackId || "",
    track.artistName || "",
    track.collectionName || "",
    track.trackName || "",
  ].join("::").toLowerCase();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
