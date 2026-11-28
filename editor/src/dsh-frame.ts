export const pluginPath = '/solo-trpg-storyboard/';
export const embeddedStoryboard = () => window.parent !== window && window.location.pathname === pluginPath + 'panel.html';
export const frameParent = () => embeddedStoryboard() ? (window.location.protocol === 'dsh-app:' ? 'dsh-app://app' : window.location.origin) : null;
