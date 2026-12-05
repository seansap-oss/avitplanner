import nodemailer from 'nodemailer';

export function makeInvitationSender(transport, origin, from) {
  return async ({ email, token, project, inviter }) => {
    const link = new URL('/', origin);
    link.hash = new URLSearchParams({ invite: token });
    await transport.sendMail({
      from,
      to: email,
      subject: 'Your AVITPlanner project invitation',
      text: [
        inviter + ' invited you to ' + project + ' in AVITPlanner.',
        'Open the invitation and use the email address that received this message.',
        link.href,
        'The invitation can be used once and expires in 48 hours.'
      ].join('\n\n'),
      disableFileAccess: true,
      disableUrlAccess: true
    });
  };
}

export function configureInvitations(settings) {
  if (!settings.smtp) return null;
  const { host, port, user, password, from } = settings.smtp;
  const transport = nodemailer.createTransport({
    host, port, secure: port === 465, requireTLS: port !== 465,
    ...(user ? { auth: { user, pass: password } } : {}),
    disableFileAccess: true, disableUrlAccess: true,
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000
  });
  return makeInvitationSender(transport, settings.origin, from);
}
