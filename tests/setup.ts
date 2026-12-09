process.env.SESSION_SECRET = 'test-session-secret-test-session-secret-0123456789';
process.env.TOKEN_KEY = Buffer.alloc(32, 7).toString('base64url');
process.env.GITHUB_CLIENT_ID = 'Iv-test';
process.env.GITHUB_CLIENT_SECRET = 'secret-test';
process.env.AI_MODE = 'fixture';
