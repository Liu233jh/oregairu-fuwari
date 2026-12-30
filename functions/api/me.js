import{json,currentUser}from'./_lib.js';
import {enrichUser} from './_profiles.js';
export async function onRequestGet({request,env}){return json({user:await enrichUser(env,await currentUser(env,request))})}
