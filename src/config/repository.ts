import { repository } from '../../package.json'

export const PROJECT_REPOSITORY_URL = repository.url.replace(/^git\+/, '').replace(/\.git$/, '')
