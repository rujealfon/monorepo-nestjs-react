import { useSuspenseQuery } from '@tanstack/react-query'

import { greetingQueryOptions } from '../api/get-greeting'

export function Greeting() {
  const { data } = useSuspenseQuery(greetingQueryOptions)

  return <p className="mt-4 text-lg">API says: {data}</p>
}
