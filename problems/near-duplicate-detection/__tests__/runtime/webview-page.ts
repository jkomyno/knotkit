/// <reference lib="dom" />
import { runtimeRecord } from '../support/cases'

document.body.dataset.record = JSON.stringify(runtimeRecord())
