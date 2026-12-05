export function readDeployment(env) {
  const port = Number(env.AVITPLANNER_PORT || 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('AVITPLANNER_PORT must be a valid TCP port.');

  let origin = null;
  if (env.AVITPLANNER_PUBLIC_ORIGIN) {
    const url = new URL(env.AVITPLANNER_PUBLIC_ORIGIN);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('AVITPLANNER_PUBLIC_ORIGIN must be an HTTPS origin with no path, query, or credentials.');
    }
    origin = url.origin;
  }
  const bootstrapEmail = env.AVITPLANNER_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const bootstrapToken = env.AVITPLANNER_BOOTSTRAP_TOKEN;
  if ((bootstrapEmail || bootstrapToken) && (!origin || !bootstrapEmail || !bootstrapToken || bootstrapToken.length < 32)) {
    throw new Error('Hosted bootstrap requires a configured HTTPS origin, an email address, and a token of at least 32 characters.');
  }

  const mailHost = env.AVITPLANNER_SMTP_HOST;
  const mailPort = Number(env.AVITPLANNER_SMTP_PORT || 587);
  const mailUser = env.AVITPLANNER_SMTP_USER;
  const mailPassword = env.AVITPLANNER_SMTP_PASSWORD;
  const mailSender = env.AVITPLANNER_SMTP_FROM;
  if (mailHost && (!origin || !mailSender || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(mailSender) ||
      Boolean(mailUser) !== Boolean(mailPassword) || !Number.isInteger(mailPort) || mailPort < 1 || mailPort > 65535)) {
    throw new Error('Email delivery requires an HTTPS origin, a valid sender address, SMTP settings, and both credentials if authentication is used.');
  }
  const allowedHosts = origin ? [new URL(origin).host] : ['127.0.0.1:' + port, 'localhost:' + port];
  return {
    origin, port, allowedHosts, bootstrapEmail, bootstrapToken,
    smtp: mailHost ? { host: mailHost, port: mailPort, user: mailUser, password: mailPassword, from: mailSender } : null
  };
}
