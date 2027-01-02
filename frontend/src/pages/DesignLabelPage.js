import React from 'react';

// Standalone Design Label + WhatsApp tool (public/tools/design-label.html), same origin so files, downloads and saved parties work.
export default function DesignLabelPage() {
  return (
    <div className="-m-4 sm:-m-6 lg:-m-8 h-[calc(100vh-4rem)] lg:h-screen" data-testid="design-label-page">
      <iframe
        title="Design Label + WhatsApp"
        src={`${process.env.PUBLIC_URL || ''}/tools/design-label.html`}
        className="w-full h-full border-0 bg-[#e9edf1]"
        allow="clipboard-write; clipboard-read; web-share"
        data-testid="design-label-frame"
      />
    </div>
  );
}
