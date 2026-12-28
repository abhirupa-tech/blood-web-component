// Bundled by the test: our catalog in A2UI's real Lit renderer.
import { A2uiLitElement, A2uiSurface } from '@a2ui/lit';
import { Catalog, MessageProcessor } from '@a2ui/web_core';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { z } from 'zod';
import { createLitCatalog } from '../src/a2ui/index.ts';

const processor = new MessageProcessor([createLitCatalog({ A2uiLitElement, Catalog, CommonSchemas, z })]);
Object.assign(globalThis, {
  send(messages: unknown[]) {
    processor.processMessages(messages as never);
    if (document.querySelector('a2ui-surface')) return;
    const surface = document.createElement('a2ui-surface') as InstanceType<typeof A2uiSurface>;
    surface.surface = [...processor.model.surfacesMap.values()][0] as never;
    document.body.append(surface);
  },
});
void A2uiSurface;
