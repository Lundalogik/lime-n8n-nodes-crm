import {
	ICredentialDataDecryptedObject,
	IHookFunctions,
	IWebhookFunctions,
	NodeOperationError,
} from 'n8n-workflow';

/**
 * The credential fields that can hold a webhook secret, with their labels.
 *
 * @internal
 * @group Utils
 */
export const WEBHOOK_SECRET_FIELDS: Record<string, string> = {
	webhookSecret: 'Webhook Secret',
	secondWebhookSecret: 'Second Webhook Secret',
};

const ACTIVE_WEBHOOK_SECRET_FIELD = 'activeWebhookSecretId';

const DEFAULT_ACTIVE_WEBHOOK_SECRET_FIELD = 'webhookSecret';

const isNonEmptyString = (value: unknown): value is string =>
	typeof value === 'string' && value !== '';

/**
 * Name of the credential field that holds the active webhook secret.
 *
 * A credential saved before the second secret existed has no selection and
 * uses the original field.
 *
 * @param credentials - The decrypted credential data
 * @returns The name of the active secret field.
 *
 * @internal
 * @group Utils
 */
function getActiveWebhookSecretField(credentials: ICredentialDataDecryptedObject): string {
	const active = credentials[ACTIVE_WEBHOOK_SECRET_FIELD];
	return typeof active === 'string' && active in WEBHOOK_SECRET_FIELDS
		? active
		: DEFAULT_ACTIVE_WEBHOOK_SECRET_FIELD;
}

/**
 * Read the active webhook secret from the credential used by the trigger node.
 *
 * The secret is stored in the credential so that n8n keeps it encrypted at
 * rest. It is sent to Lime when the webhook is registered and used to verify
 * the HMAC signature of each incoming webhook request.
 *
 * @param context - The n8n hook or webhook context of the trigger node
 * @param credentialType - Name of the credential type holding the secret
 * @returns The active webhook secret from the credential.
 *
 * @throws {NodeOperationError} If the active secret field of the credential is empty.
 *
 * @public
 * @group Utils
 */
export async function getWebhookSecret(
	context: IHookFunctions | IWebhookFunctions,
	credentialType: string,
): Promise<string> {
	const credentials = await context.getCredentials(credentialType);
	const activeField = getActiveWebhookSecretField(credentials);
	const webhookSecret = credentials[activeField];
	if (!isNonEmptyString(webhookSecret)) {
		throw new NodeOperationError(
			context.getNode(),
			`The credential has no ${WEBHOOK_SECRET_FIELDS[activeField]}. Add one to the ` +
				'credential and re-activate the workflow.',
		);
	}
	return webhookSecret;
}

/**
 * Read the secrets a delivery may be signed with: the active webhook secret
 * and, while a rotation is in progress, the other one.
 *
 * Lime signs with the secret a subscription was registered with. After the
 * active secret is switched, subscriptions keep the old secret until their
 * workflow is re-activated, so both secrets have to be accepted for them to
 * keep working.
 *
 * @param context - The n8n hook or webhook context of the trigger node
 * @param credentialType - The credential type that holds the secrets
 * @returns The active secret first, then the other one if it is set
 *
 * @throws {NodeOperationError} if the active secret field of the credential is empty
 *
 * @public
 * @group Utils
 */
export async function getWebhookSecrets(
	context: IHookFunctions | IWebhookFunctions,
	credentialType: string,
): Promise<string[]> {
	const activeSecret = await getWebhookSecret(context, credentialType);
	const credentials = await context.getCredentials(credentialType);
	const allSecrets = Object.keys(WEBHOOK_SECRET_FIELDS)
		.map((field) => credentials[field])
		.filter(isNonEmptyString);
	// A Set keeps insertion order, so the active secret stays first
	return [...new Set([activeSecret, ...allSecrets])];
}
