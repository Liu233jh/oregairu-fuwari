import {json} from './_lib.js';
import {currentMember} from './_profiles.js';
export async function onRequestGet({request,env}){return json({user:await currentMember(env,request)})}
