import { defineConfig, devices } from '@playwright/test';

/**
 * The tests in real browsers (npm run test:browser). WebKit is the engine of Safari;
 * android and iphone simulate the screen of a phone (touch, size, density), not its virtual keyboard.
 */
const address = 'http://127.0.0.1:5502';
const onGitHub = !!process.env.CI;

export default defineConfig({
    testDir: 'tests/browser',
    forbidOnly: onGitHub,
    reporter: onGitHub ? [['list'], ['github']] : 'list',
    // When a test fails, a recording of it is kept in test-results/.
    use: { baseURL: address, trace: 'retain-on-failure' },
    webServer: { command: 'node tests/browser/server.js', url: address + '/examples/', reuseExistingServer: !onGitHub },
    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
        { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
        { name: 'webkit', use: { ...devices['Desktop Safari'] } },
        { name: 'android', use: { ...devices['Pixel 7'] } },
        { name: 'iphone', use: { ...devices['iPhone 14'] } }
    ]
});
