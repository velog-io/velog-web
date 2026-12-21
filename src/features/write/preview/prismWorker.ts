// Prism otherwise installs its own message handler and parses our messages as JSON.
Object.assign(self, { Prism: { disableWorkerMessageHandler: true } });
