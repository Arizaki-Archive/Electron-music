const { ipcRenderer } = require('electron');
const ytdl = require('ytdl-core');
const soundcloud = require('soundcloud.ts');

const searchInput = document.getElementById('search-input');
const resultsContainer = document.getElementById('results-container');
const audioPlayer = document.getElementById('audio-player');

let currentTrack = null;

async function searchMusic() {
  const query = searchInput.value;
  if (!query) return;

  // Recherche sur YouTube
  const youtubeResults = await searchYouTube(query);
  displayResults(youtubeResults, 'YouTube');

  // Recherche sur SoundCloud
  const soundcloudResults = await searchSoundCloud(query);
  displayResults(soundcloudResults, 'SoundCloud');
}

async function searchYouTube(query) {
  try {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const response = await fetch(searchUrl);
    const html = await response.text();
    const videoIds = extractVideoIds(html);
    return videoIds.map(id => ({
      id,
      title: `YouTube Track ${id}`,
      source: 'YouTube'
    }));
  } catch (error) {
    console.error('Error searching YouTube:', error);
    return [];
  }
}

function extractVideoIds(html) {
  const regex = /\/watch\?v=([a-zA-Z0-9_-]{11})/g;
  const matches = html.match(regex);
  return matches ? matches.map(match => match.split('v=')[1]) : [];
}

async function searchSoundCloud(query) {
  try {
    const client = soundcloud.createClient({
      clientId: 'YOUR_SOUNDCLOUD_CLIENT_ID'
    });
    const tracks = await client.tracks.searchV2({ q: query });
    return tracks.collection.map(track => ({
      id: track.id,
      title: track.title,
      source: 'SoundCloud'
    }));
  } catch (error) {
    console.error('Error searching SoundCloud:', error);
    return [];
  }
}

function displayResults(results, source) {
  results.forEach(result => {
    const trackElement = document.createElement('div');
    trackElement.className = 'track';
    trackElement.innerHTML = `
      <span>${result.title} (${source})</span>
      <button onclick="playTrack('${result.id}', '${result.source}')">Play</button>
    `;
    resultsContainer.appendChild(trackElement);
  });
}

async function playTrack(id, source) {
  try {
    let streamUrl;
    if (source === 'YouTube') {
      streamUrl = await getYouTubeStreamUrl(id);
    } else if (source === 'SoundCloud') {
      streamUrl = await getSoundCloudStreamUrl(id);
    }

    if (streamUrl) {
      audioPlayer.src = streamUrl;
      audioPlayer.play();
      currentTrack = { id, source };
      updateDiscordRPC();
    }
  } catch (error) {
    console.error('Error playing track:', error);
  }
}

async function getYouTubeStreamUrl(videoId) {
  const videoInfo = await ytdl.getInfo(videoId);
  const format = ytdl.chooseFormat(videoInfo.formats, { quality: 'highestaudio' });
  return format.url;
}

async function getSoundCloudStreamUrl(trackId) {
  const client = soundcloud.createClient({
    clientId: 'YOUR_SOUNDCLOUD_CLIENT_ID'
  });
  const track = await client.tracks.getV2(trackId);
  return track.media.transcodings[0].url;
}

function updateDiscordRPC() {
  if (currentTrack) {
    ipcRenderer.send('update-discord-rpc', {
      details: `Listening to ${currentTrack.id}`,
      state: `From ${currentTrack.source}`,
      largeImageKey: 'music',
      largeImageText: 'Music Player'
    });
  }
}

window.searchMusic = searchMusic;
window.playTrack = playTrack;
