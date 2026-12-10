/**
 * Choix du fournisseur de stockage distant selon la configuration.
 * C'est le seul endroit à modifier pour brancher un autre serveur.
 */
import { createGitHubProvider } from './github.js';
import { createStaticProvider } from './static.js';

/**
 * @param {{repo?: string, token?: string}} config Configuration enregistrée sur l'appareil
 * @param {{fetchFn?: typeof fetch}} [options]
 * @returns le fournisseur GitHub si dépôt et jeton sont renseignés, sinon la lecture seule du site
 */
export function createRemote(config = {}, options = {}) {
  if (config.repo && config.token) return createGitHubProvider(config, options);
  return createStaticProvider(options);
}
