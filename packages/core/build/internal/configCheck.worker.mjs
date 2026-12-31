import { parentPort, workerData } from 'node:worker_threads';
import { checkConfig } from './configCheck.mjs';

if (parentPort) parentPort.postMessage(checkConfig(workerData.root));
