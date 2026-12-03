import { buildTopicIndex, directVideoCounts } from "./ranking.mjs";

export function filterApprovedCatalog(catalog, ids) {
    if (!(ids instanceof Set)) throw Error("Approved channel snapshot is unavailable");
    const videos = catalog.videos.filter(video => ids.has(video.channelId));
    const channels = catalog.channels.filter(channel => ids.has(channel.id));
    const nodes = catalog.nodes.map(node => ({
        ...node
    }));
    const byId = new Map(nodes.map(node => [ node.id, node ]));
    const topicIndex = buildTopicIndex(videos, byId), direct = directVideoCounts(videos, byId);
    for (const node of nodes) {
        const list = topicIndex.get(node.id) || [];
        node.videoCount = list.length;
        node.directVideoCount = direct[node.id] || 0;
        node.authorCount = new Set(list.map(video => video.channelId)).size;
    }
    return {
        ...catalog,
        nodes: nodes,
        channels: channels,
        videos: videos,
        byId: byId,
        topicIndex: topicIndex,
        meta: {
            ...catalog.meta,
            matchedVideos: videos.length,
            matchedChannels: new Set(videos.map(video => video.channelId)).size
        }
    };
}