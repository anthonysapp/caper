import type { KitchenSinkApplication } from '@/KitchenSinkApplication';
import { normaliseHash } from '@/shell/nav';

export default async function main(_app: KitchenSinkApplication) {
  normaliseHash();
}
