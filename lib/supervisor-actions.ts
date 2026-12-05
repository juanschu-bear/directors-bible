'use server'
import {z} from 'zod'
import {requireUser} from './auth'
import {enqueueCheck} from './supervisor'
export async function rerunCheck(tryId:string){const {userId}=await requireUser();return enqueueCheck(z.uuid().parse(tryId),userId)}
