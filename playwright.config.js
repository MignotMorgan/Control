import { defineConfig, devices } from '@playwright/test';

/**
 * Les essais dans de vrais navigateurs (npm run test:browser). WebKit est le moteur de Safari ;
 * android et iphone simulent l'écran d'un téléphone (tactile, taille, densité), pas son clavier virtuel.
 */
const address = 'http://127.0.0.1:5502';
const onGitHub = !!process.env.CI;

export default defineConfig({
    testDir: 'tests/browser',
    forbidOnly: onGitHub,
    reporter: onGitHub ? [['list'], ['github']] : 'list',
    // En cas d'échec, un enregistrement de l'essai est gardé dans test-results/.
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
