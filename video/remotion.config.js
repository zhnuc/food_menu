import { Config } from '@remotion/cli/config';

// Use the Chrome that is already installed instead of downloading a browser.
Config.setBrowserExecutable('C:/Program Files/Google/Chrome/Application/chrome.exe');
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setCrf(16);
