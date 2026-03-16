const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const DiscordRPC = require('discord-rpc');

let mainWindow;
let rpc;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      enableRemoteModule: true,
      webSecurity: false
    },
    show: false
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.loadFile('index.html');

  if (process.env.NODE_ENV === 'development') {
    mainWindow.webContents.openDevTools();
  }
}

function initializeDiscordRPC() {
  try {
    rpc = new DiscordRPC.Client({ transport: 'ipc' });
    
    rpc.on('ready', () => {
      console.log('Discord RPC connected');
      rpc.setActivity({
        details: 'Music Player',
        state: 'Ready to play',
        largeImageKey: 'music',
        largeImageText: 'Electron Music Player',
        startTimestamp: Date.now()
      });
    });

    rpc.on('disconnected', () => {
      console.log('Discord RPC disconnected');
    });

    rpc.login({ clientId: 'YOURIDSCORDCLIENTID' }).catch(err => {
      console.error('Failed to connect to Discord RPC:', err);
    });
  } catch (error) {
    console.error('Error initializing Discord RPC:', error);
  }
}

// Fonction pour obtenir l'URL de stream avec play-dl
async function getStreamUrlWithPlayDl(videoId) {
  try {
    const playdl = require('play-dl');
    
    // Vérifier si c'est une URL YouTube valide
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    const isValid = playdl.yt_validate(url);
    
    if (!isValid) {
      throw new Error('Invalid YouTube URL');
    }

    // Obtenir les informations de la vidéo
    const info = await playdl.video_info(url);
    
    if (!info) {
      throw new Error('Could not get video info');
    }

    // Obtenir le stream audio
    const stream = await playdl.stream(url, { quality: 2 }); // quality 2 = audio only
    
    return {
      url: stream.url,
      info: {
        title: info.video_details.title,
        duration: info.video_details.durationInSec,
        thumbnail: info.video_details.thumbnails[0]?.url
      }
    };
  } catch (error) {
    console.error('Error with play-dl:', error);
    throw error;
  }
}

// Fonction alternative avec youtube-dl-exec
async function getStreamUrlWithYoutubeDlExec(videoId) {
  try {
    const youtubedl = require('youtube-dl-exec');
    
    const output = await youtubedl(`https://www.youtube.com/watch?v=${videoId}`, {
      dumpSingleJson: true,
      noPlaylist: true,
      format: 'bestaudio/best'
    });

    if (!output || !output.formats) {
      throw new Error('No formats found');
    }

    // Trouver le meilleur format audio
    const audioFormat = output.formats.find(f => 
      f.acodec && f.acodec !== 'none' && f.vcodec === 'none'
    ) || output.formats.find(f => 
      f.acodec && f.acodec !== 'none'
    );

    if (!audioFormat || !audioFormat.url) {
      throw new Error('No audio format found');
    }

    return {
      url: audioFormat.url,
      info: {
        title: output.title,
        duration: output.duration,
        thumbnail: output.thumbnail
      }
    };
  } catch (error) {
    console.error('Error with youtube-dl-exec:', error);
    throw error;
  }
}

// Fonction de recherche YouTube avec play-dl
async function searchYouTubeWithPlayDl(query) {
  try {
    const playdl = require('play-dl');
    
    const searched = await playdl.search(query, {
      limit: 20,
      source: { youtube: 'video' }
    });

    return searched.map(video => ({
      id: video.id,
      title: video.title,
      thumbnail: video.thumbnails[0]?.url || '',
      duration: video.durationInSec || 0,
      uploader: video.channel?.name || 'Unknown',
      url: video.url,
      source: 'YouTube'
    }));
  } catch (error) {
    console.error('Error searching with play-dl:', error);
    throw error;
  }
}

app.whenReady().then(async () => {
  createWindow();
  initializeDiscordRPC();

  // IPC Handlers
  ipcMain.on('update-discord-rpc', (event, activity) => {
    if (rpc) {
      try {
        rpc.setActivity({
          ...activity,
          startTimestamp: Date.now()
        });
      } catch (error) {
        console.error('Error updating Discord RPC:', error);
      }
    }
  });

  // Handler pour obtenir l'URL de stream
  ipcMain.handle('get-stream-url', async (event, videoId) => {
    let lastError;

    // Essayer play-dl en premier
    try {
      console.log('Trying play-dl...');
      const result = await getStreamUrlWithPlayDl(videoId);
      return result;
    } catch (error) {
      console.log('play-dl failed:', error.message);
      lastError = error;
    }

    // Essayer youtube-dl-exec
    try {
      console.log('Trying youtube-dl-exec...');
      const result = await getStreamUrlWithYoutubeDlExec(videoId);
      return result;
    } catch (error) {
      console.log('youtube-dl-exec failed:', error.message);
      lastError = error;
    }

    // Si tout échoue
    throw new Error(`All methods failed. Last error: ${lastError.message}`);
  });

  // Handler pour rechercher des vidéos
  ipcMain.handle('search-youtube', async (event, query) => {
    try {
      return await searchYouTubeWithPlayDl(query);
    } catch (error) {
      console.error('Error searching YouTube:', error);
      throw error;
    }
  });

  // Handler pour vérifier les bibliothèques disponibles
  ipcMain.handle('check-libraries', async () => {
    const libraries = {
      'play-dl': false,
      'youtube-dl-exec': false
    };

    try {
      require('play-dl');
      libraries['play-dl'] = true;
    } catch (e) {
      console.log('play-dl not available');
    }

    try {
      require('youtube-dl-exec');
      libraries['youtube-dl-exec'] = true;
    } catch (e) {
      console.log('youtube-dl-exec not available');
    }

    return libraries;
  });

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') {
    if (rpc) {
      try {
        rpc.destroy();
      } catch (error) {
        console.error('Error destroying Discord RPC:', error);
      }
    }
    app.quit();
  }
});

app.on('before-quit', () => {
  if (rpc) {
    try {
      rpc.destroy();
    } catch (error) {
      console.error('Error destroying Discord RPC:', error);
    }
  }
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});