import { defineConfig } from 'vitest/config';

// Tests that run the real model. They need the built worker and download the model once.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/model/**/*.test.ts'],
  },
});
