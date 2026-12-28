// Gives the Storybook page access to the measurements inside the frame.
import * as measure from './measure.js';
globalThis.measure = measure;
