export const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64');

// Structural fixtures for the format checks. These video containers do not encode playable frames.
function box(type,...parts){
 const data=Buffer.concat(parts),header=Buffer.alloc(8);
 header.writeUInt32BE(header.length+data.length);header.write(type,4,'ascii');
 return Buffer.concat([header,data]);
}
export const mp4=Buffer.concat([box('ftyp',Buffer.from('isom\0\0\0\0')),box('moov',box('trak',box('mdia'))),box('mdat',Buffer.from([1,2,3]))]);
export const webm=Buffer.from('1a45dfa3874282847765626d18538067ff1654ae6b81a11f43b67581a3','hex');
