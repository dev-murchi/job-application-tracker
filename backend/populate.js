const { createEnvironmentConfigSource } = require('./adapters/infrastructure/config');
const fs = require('fs/promises');
const {
  createUserSchema,
  createJobSchema,
} = require('./adapters/infrastructure/database/mongodb/schemas');
const {
  createMongoConnectionManager,
} = require('./adapters/infrastructure/database/mongodb/mongo-connection-manager');
const {
  createBcryptCryptoService,
} = require('./adapters/infrastructure/crypto/bcrypt-crypto.service');

const rawConfig = createEnvironmentConfigSource().read();

const configService = { get: (key) => rawConfig[key] };

const loggerService = {
  info: (msg, meta) => console.log('[info]', msg, meta ?? ''),
  warn: (msg, meta) => console.warn('[warn]', msg, meta ?? ''),
  error: (msg, meta) => console.error('[error]', msg, meta ?? ''),
  debug: () => {},
  http: () => {},
};

const populateJobs = async () => {
  const dbConnectionManager = createMongoConnectionManager({
    configService,
    loggerService,
  });

  const connection = dbConnectionManager.getDriverInstance();

  await dbConnectionManager.connect(rawConfig.mongoUrl);

  const User = connection.model('User', createUserSchema({ configService }));
  const Job = connection.model('Job', createJobSchema({ configService }));

  let user = await User.findOne({ email: 'test@user.com' });

  if (!user) {
    loggerService.info('Seed user not found — creating test user', { email: 'test@user.com' });
    const cryptoService = createBcryptCryptoService();
    // Create a minimal seed user that satisfies the model validators
    user = await User.create({
      name: 'Test User',
      email: 'test@user.com',
      password: await cryptoService.hash('TestPass.123'),
      lastName: 'Seed',
      location: 'Remote',
    });
    loggerService.info('Seed user created', {
      id: user._id?.toString?.() || user._id,
      email: user.email,
    });
  }

  const jsonJobs = JSON.parse(await fs.readFile('./mockData.json', 'utf-8'));
  const jobs = jsonJobs.map((job) => ({ ...job, createdBy: user._id }));

  await Job.deleteMany({ createdBy: user._id });
  await Job.create(jobs);

  await dbConnectionManager.close();
};

populateJobs()
  .then(() => {
    console.log('Done — jobs populated successfully');
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
