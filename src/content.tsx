import React from 'react'
import { createRoot } from 'react-dom/client'
import ChatApp from './ChatApp'
import { preventAutoSubmit } from './utils/domAutomator'
import './index.css'

const init = () => {
  console.log('[PCS Extension] Initializing content script...');
  preventAutoSubmit();

  const rootElement = document.createElement('div')
  rootElement.id = 'pcs-chat-extension-root'
  
  const renderApp = () => {
    console.log('[PCS Extension] Rendering React App...');
    const root = createRoot(rootElement)
    root.render(
      <React.StrictMode>
        <ChatApp />
      </React.StrictMode>
    )
  };

  // Ensure we can append even if body isn't ready yet
  if (document.body) {
    console.log('[PCS Extension] document.body found, appending root.');
    document.body.appendChild(rootElement);
    renderApp();
  } else {
    console.log('[PCS Extension] document.body not found, waiting for DOMContentLoaded.');
    document.addEventListener('DOMContentLoaded', () => {
      document.body.appendChild(rootElement);
      renderApp();
    });
  }
}

init()