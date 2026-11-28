import {connection} from 'next/server'
import {appOrigin} from '@/lib/buzzy/oauth'
export async function GET(){await connection();return Response.json({client_id:appOrigin()+'/api/buzzy/client',client_name:'Directors Bible',client_uri:appOrigin(),redirect_uris:[appOrigin()+'/api/buzzy/callback'],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'})}
